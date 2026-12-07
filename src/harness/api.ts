// ApiAgent: the hosted path. The browser talks to our Go server (/api/claude), which adds the
// API key and picks the model for the tier. Tool calls run here in the browser, because the
// engine lives here: we loop round by round, the server proxies one Messages call at a time.
import { AgentError, type Agent, type CallOpts, type Msg } from "./agent";

type TextBlock = { type: "text"; text: string };
type ToolUse = { type: "tool_use"; id: string; name: string; input: Record<string, unknown>; _json?: string };
type ToolResult = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
type Block = TextBlock | ToolUse;
type ApiMsg = { role: "user" | "assistant"; content: string | (Block | ToolResult)[] };

export interface Health { claude: boolean; store: boolean; auth: boolean; }

const MAX_ROUNDS = 5;

export function accessCode(): string {
  try { return localStorage.getItem("mens-rea:access") ?? ""; } catch { return ""; }
}
export function setAccessCode(code: string) {
  try { localStorage.setItem("mens-rea:access", code.trim()); } catch { /* memory only */ }
}
export const apiHeaders = (): Record<string, string> => {
  const c = accessCode();
  return c ? { "X-Access-Code": c } : {};
};

/** Ask the hosting server what it offers. Null when the page isn't served by our server. */
export async function serverHealth(): Promise<Health | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch("api/health", { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    return (await r.json()) as Health;
  } catch { return null; }
}

/** Merge a string or turn list into API messages: alternating roles, starting with the user. */
export function toApiMessages(input: string | Msg[]): ApiMsg[] {
  const turns: Msg[] = typeof input === "string" ? [{ role: "user", content: input }] : input;
  const out: ApiMsg[] = [];
  for (const t of turns) {
    if (!t.content.trim()) continue; // the API rejects empty text
    const last = out[out.length - 1];
    if (last && last.role === t.role && typeof last.content === "string") last.content += `\n\n${t.content}`;
    else out.push({ role: t.role, content: t.content });
  }
  return out;
}

/** Read one JSON value out of a reply: whole text, a fenced block, or first bracket to last. */
export function parseJsonLoose<T>(text: string): T {
  const tries = [text.trim()];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) tries.push(fence[1].trim());
  const a = text.search(/[[{]/), b = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries) { try { return JSON.parse(t) as T; } catch { /* next */ } }
  throw new AgentError("invalid_json", "The reply held no JSON.", text);
}

/** An assistant turn to send back after tool use: the API rejects empty or blank text blocks. */
export function assistantContent(blocks: Block[]): Block[] {
  return blocks.filter((b) => b.type !== "text" || b.text.trim() !== "");
}

/** Parse Anthropic's server-sent events into content blocks and a stop reason. */
export async function readStream(body: ReadableStream<Uint8Array>, onText?: (t: string) => void): Promise<{ blocks: Block[]; stop: string }> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  const blocks: Block[] = [];
  let stop = "end_turn", buf = "";
  const text = () => blocks.filter((b): b is TextBlock => b.type === "text").map((b) => b.text).join("");
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const raw = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      if (!data) continue;
      let ev: { type: string; index?: number; content_block?: Block; delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string }; error?: { message?: string } };
      try { ev = JSON.parse(data); } catch { continue; }
      if (ev.type === "content_block_start" && ev.content_block && ev.index !== undefined) {
        // Thinking blocks are the model's private reasoning: never shown, never sent back as text.
        const t = ev.content_block.type as string;
        if (t === "tool_use") blocks[ev.index] = { ...ev.content_block, input: {}, _json: "" } as ToolUse;
        else if (t === "text") blocks[ev.index] = { type: "text", text: (ev.content_block as TextBlock).text ?? "" };
      } else if (ev.type === "content_block_delta" && ev.index !== undefined && ev.delta) {
        const b = blocks[ev.index];
        if (b?.type === "text" && ev.delta.text) { b.text += ev.delta.text; onText?.(text()); }
        if (b?.type === "tool_use" && ev.delta.partial_json) b._json += ev.delta.partial_json;
      } else if (ev.type === "content_block_stop" && ev.index !== undefined) {
        const b = blocks[ev.index];
        if (b?.type === "tool_use") { try { b.input = b._json ? JSON.parse(b._json) : {}; } catch { b.input = {}; } delete b._json; }
      } else if (ev.type === "message_delta" && ev.delta?.stop_reason) {
        stop = ev.delta.stop_reason;
      } else if (ev.type === "error") {
        throw new AgentError("upstream_error", ev.error?.message ?? "Claude returned an error.");
      }
    }
    if (done) break;
  }
  return { blocks: blocks.filter(Boolean), stop };
}

export class ApiAgent implements Agent {
  readonly mode = "claude" as const;
  readonly toolsOk = true;

  async text(input: string | Msg[], o: CallOpts) { return this.run(input, o, false); }

  async json<T>(input: string | Msg[], o: CallOpts): Promise<T> {
    return parseJsonLoose<T>(await this.run(input, o, true));
  }

  private async run(input: string | Msg[], o: CallOpts, wantJson: boolean): Promise<string> {
    const messages = toApiMessages(input);
    if (wantJson) {
      const last = messages[messages.length - 1];
      if (typeof last.content === "string") last.content += "\n\nReply with only the JSON value: no prose and no code fences.";
    }
    const tools = o.tools?.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema ?? { type: "object", properties: {} } }));
    let all = "", dropped = "";
    const join = (a: string, b: string) => (a && b ? `${a}\n\n${b}` : a || b);
    let decided = !o.preambleTools?.length; // stream live once the model has made its pre-reply calls (L32)
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const prev = all, live = decided;
      const { blocks, stop } = await this.call({ tier: o.tier, messages, tools, effort: o.tier === "quick" ? undefined : o.effort }, live ? (t) => o.onText?.(join(prev, t)) : () => {}, o.signal);
      const said = blocks.filter((b): b is TextBlock => b.type === "text").map((b) => b.text).join("").trim();
      const uses = blocks.filter((b): b is ToolUse => b.type === "tool_use");
      const preamble = !live && stop === "tool_use" && uses.some((u) => o.preambleTools!.includes(u.name));
      if (preamble) { dropped = join(dropped, said); decided = true; }
      else { all = join(all, said); if (!live && said) o.onText?.(all); }
      if (stop !== "tool_use" || !uses.length || !o.tools) break;
      messages.push({ role: "assistant", content: assistantContent(blocks) });
      const results: ToolResult[] = [];
      for (const u of uses) {
        const tool = o.tools.find((t) => t.name === u.name);
        try {
          if (!tool) throw new Error(`No tool named ${u.name}.`);
          const r = await tool.execute(u.input ?? {});
          results.push({ type: "tool_result", tool_use_id: u.id, content: typeof r === "string" ? r : JSON.stringify(r ?? "ok") });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: u.id, content: `Error: ${(e as Error).message}`, is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
      if (said && !preamble && uses.every((u) => o.finalTools?.includes(u.name))) break; // replied; nothing left to say
    }
    if (!all.trim()) all = dropped; // the model put its whole reply before the check
    if (!all.trim()) throw new AgentError("empty_completion", "Claude produced no text.");
    o.onText?.(all);
    return all;
  }

  private async call(body: unknown, onText: (t: string) => void, signal?: AbortSignal) {
    let r: Response;
    try {
      r = await fetch("api/claude", { method: "POST", headers: { "Content-Type": "application/json", ...apiHeaders() }, body: JSON.stringify(body), signal });
    } catch (e) {
      throw new AgentError(signal?.aborted ? "cancelled" : "upstream_error", String(e));
    }
    if (!r.ok || !r.body) {
      const code = r.status === 401 ? "not_granted" : r.status === 429 ? "rate_limited" : r.status === 503 ? "sampling_disabled" : "upstream_error";
      throw new AgentError(code, `Server answered ${r.status}`);
    }
    return readStream(r.body, onText);
  }
}
