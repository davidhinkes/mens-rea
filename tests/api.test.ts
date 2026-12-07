import { describe, expect, it } from "vitest";
import { assistantContent, parseJsonLoose, readStream, toApiMessages } from "../src/harness/api";

const sse = (events: object[]) => new ReadableStream<Uint8Array>({
  start(c) {
    const enc = new TextEncoder();
    // Split mid-event to prove the parser buffers across chunks.
    const text = events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join("");
    c.enqueue(enc.encode(text.slice(0, 37)));
    c.enqueue(enc.encode(text.slice(37)));
    c.close();
  },
});

describe("Claude API client", () => {
  it("reads streamed text and tool calls", async () => {
    const seen: string[] = [];
    const { blocks, stop } = await readStream(sse([
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "*sighs* " } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Fine." } },
      { type: "content_block_stop", index: 0 },
      { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t1", name: "reveal_fact", input: {} } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: "{\"fact_" } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: "id\":\"f_grab\"}" } },
      { type: "content_block_stop", index: 1 },
      { type: "message_delta", delta: { stop_reason: "tool_use" } },
    ]), (t) => seen.push(t));
    expect(stop).toBe("tool_use");
    expect(blocks[0]).toEqual({ type: "text", text: "*sighs* Fine." });
    expect(blocks[1]).toMatchObject({ type: "tool_use", id: "t1", name: "reveal_fact", input: { fact_id: "f_grab" } });
    expect(seen.at(-1)).toBe("*sighs* Fine.");
  });

  it("merges turns into alternating messages", () => {
    expect(toApiMessages([{ role: "user", content: "rules" }, { role: "user", content: "hi" }, { role: "assistant", content: "yo" }, { role: "user", content: "q" }]))
      .toEqual([{ role: "user", content: "rules\n\nhi" }, { role: "assistant", content: "yo" }, { role: "user", content: "q" }]);
  });

  it("finds JSON in untidy replies", () => {
    expect(parseJsonLoose<{ a: number }>('Sure! ```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose<number[]>("Here: [1,2] done")).toEqual([1, 2]);
    expect(() => parseJsonLoose("no json here")).toThrow();
  });
});

describe("L1: empty text", () => {
  it("drops blank text blocks from an assistant tool turn", () => {
    const out = assistantContent([
      { type: "text", text: "" },
      { type: "text", text: "  \n" },
      { type: "tool_use", id: "t1", name: "reveal_fact", input: {} },
    ]);
    expect(out).toEqual([{ type: "tool_use", id: "t1", name: "reveal_fact", input: {} }]);
  });
  it("skips empty turns when building messages", () => {
    const out = toApiMessages([
      { role: "user", content: "Hello" },
      { role: "assistant", content: "" },
      { role: "user", content: "Anyone there?" },
    ]);
    expect(out).toEqual([{ role: "user", content: "Hello\n\nAnyone there?" }]);
  });
});

describe("L7: thinking blocks", () => {
  it("are skipped, not turned into text", async () => {
    const r = await readStream(sse([
      { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "hmm" } },
      { type: "content_block_stop", index: 0 },
      { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Hello." } },
      { type: "content_block_stop", index: 1 },
      { type: "message_delta", delta: { stop_reason: "end_turn" } },
    ]));
    expect(r.blocks).toEqual([{ type: "text", text: "Hello." }]);
  });
});

describe("L32: words written before a reveal check never reach the player", () => {
  const round = (text: string, tool?: string) => {
    const ev: object[] = [];
    if (text) ev.push({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }, { type: "content_block_stop", index: 0 });
    if (tool) ev.push({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t" + tool, name: tool, input: {} } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: "{}" } }, { type: "content_block_stop", index: 1 });
    ev.push({ type: "message_delta", delta: { stop_reason: tool ? "tool_use" : "end_turn" } });
    return new Response(sse(ev), { status: 200 });
  };
  const run = async (rounds: Response[]) => {
    const { ApiAgent } = await import("../src/harness/api");
    const real = globalThis.fetch; let i = 0;
    globalThis.fetch = (async () => rounds[i++]) as typeof fetch;
    const seen: string[] = [];
    const tools = ["reveal_fact", "record_statement"].map((name) => ({ name, description: "", execute: () => "ok" }));
    try {
      const text = await new ApiAgent().text("hi", { tier: "quick", tools, onText: (t) => seen.push(t), preambleTools: ["reveal_fact"], finalTools: ["record_statement"] });
      return { text, seen, calls: i };
    } finally { globalThis.fetch = real; }
  };
  it("drops pre-check chatter, shows only the reply, and never withdraws shown text (L2)", async () => {
    const { text, seen } = await run([round("Let me check whether I open up.", "reveal_fact"), round("*sighs* It was Eli.")]);
    expect(text).toBe("*sighs* It was Eli.");
    expect(seen.some((t) => t.includes("check"))).toBe(false);
    for (let k = 1; k < seen.length; k++) expect(seen[k].startsWith(seen[k - 1])).toBe(true);
  });
  it("keeps a reply written before an after-reply tool, and ends the turn there (no repeat)", async () => {
    const { text, calls } = await run([round("I saw him grab her.", "record_statement"), round("I saw him grab her.")]);
    expect(text).toBe("I saw him grab her.");
    expect(calls).toBe(1);
  });
  it("falls back to the pre-check words if nothing comes after", async () => {
    const { text } = await run([round("I don't want to talk about that.", "reveal_fact"), round("")]);
    expect(text).toBe("I don't want to talk about that.");
  });
});
