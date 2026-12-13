// Regression guards for lessons in docs/lessons.md. Each test names the lesson it covers.
import { describe, expect, it } from "vitest";
import vanceJson from "../content/cases/vance.json";
import { rulingGranted } from "../src/engine/game";
import { LEGAL_CODE } from "../src/engine/rules";
import type { CaseFile } from "../src/engine/types";
import { MockAgent } from "../src/harness/agent";

const vance = vanceJson as unknown as CaseFile;
import director from "../src/harness/director.ts?raw";

describe("L10: offline mode covers every structured call", () => {
  // Each agent.json call names a mock role. A role MockAgent doesn't know returns a generic
  // placeholder, which breaks that screen offline without any error.
  const roles = [...director.matchAll(/agent\.json[\s\S]{0,600}?mock: \{ role: "([a-z-]+)"/g)].map((m) => m[1]);
  it("finds the roles", () => { expect(roles.length).toBeGreaterThanOrEqual(10); });
  for (const role of new Set(roles)) {
    it(`MockAgent answers "${role}"`, async () => {
      const mock = new MockAgent();
      const call = mock.json<Record<string, unknown>>('Question: """Isn\'t it true?"""', { tier: "quick", mock: { role } });
      if (role === "generator") { await expect(call).rejects.toThrow(); return; } // needs Claude, says so
      expect(await call).not.toEqual({ line: "(placeholder)" });
    });
  }
});

describe("L11: rulings are read from the ORDER line", () => {
  it("doesn't take the judge's words for the order", () => {
    expect(rulingGranted("Judge: I'm not inclined to say GRANTED here.\n\nORDER: DENIED. No change.")).toBe(false);
    expect(rulingGranted("Judge: Denied in part? No.\n\nORDER: GRANTED. The statement is suppressed.")).toBe(true);
  });
});

describe("L12: law the game cites exists in the legal code", () => {
  const ids = new Set(LEGAL_CODE.map((r) => r.id));
  it("every motion and charge in the handwritten case cites a real rule id", () => {
    for (const m of vance.motions) expect(ids.has(m.rule), m.rule).toBe(true);
    expect(ids.has(vance.charge.code)).toBe(true);
    if (vance.lesserCharge) expect(ids.has(vance.lesserCharge.code)).toBe(true);
  });
  it("the trial rules the UI and prompts lean on are in the code", () => {
    for (const id of ["PC 1054.3", "5th Am", "EC 765 / 767", "EC 780", "CALCRIM 220"]) expect(ids.has(id), id).toBe(true);
  });
});

describe("L13: findings read correctly in court", () => {
  it("every damaging fact a defense witness knows has text, so the People's cross has something to say", () => {
    for (const ch of vance.characters.filter((c) => c.side !== "prosecution")) {
      for (const f of vance.facts.filter((x) => !x.helpsDefense && x.knownBy.includes(ch.id))) expect(f.text.length).toBeGreaterThan(10);
    }
  });
  it("defense-side characters in the handwritten case have a weakness for the People to attack", () => {
    for (const ch of vance.characters.filter((c) => c.side !== "prosecution")) expect(ch.weakness, ch.id).toBeTruthy();
  });
});

describe("L20: every roll is the player's (D34)", () => {
  it("bluff objections and broken promises never roll for the prosecution", async () => {
    const { challengeClaims, brokenPromises, newCareer, newProgress } = await import("../src/engine/game");
    const career = newCareer("T", "local_kid");
    const pr = newProgress(vance, career);
    const before = pr.log.length;
    const r = challengeClaims(vance, pr, career, [{ claim: "x", contradicts: false }], 4, () => 0.999);
    expect(pr.log[before].success).toBe(true);
    expect(r.results[0].caught).toBe(false); // the roll's success is good for you
    brokenPromises(pr, [{ claim: "y", contradicts: false }]);
    expect(pr.log.length).toBe(before + 1); // promises roll nothing
  });
  it("UI wording: success is success, colored for you", async () => {
    const { resultWord } = await import("../src/ui/kit");
    const d = { label: "The judge rules on the objection", roll: 15, mods: [], total: 15, dc: 12, success: true };
    expect(resultWord(d)).toBe("success");
    expect(resultWord({ ...d, success: false })).toBe("failure");
  });
});

describe("L21: a roll that can't succeed says why", () => {
  it("a weak motion carries the note and fails even on a natural 20", async () => {
    const { fileMotion, newCareer, newProgress } = await import("../src/engine/game");
    const career = newCareer("T", "local_kid");
    const pr = newProgress(vance, career);
    const d = fileMotion(vance, pr, career, "m_suppress", 1, 1, () => 0.999);
    expect(d.roll).toBe(20);
    expect(d.success).toBe(false);
    expect(d.note).toMatch(/too weak/);
  });
});

describe("L28: the case generator gets a budget it can finish in, and the law ids it needs", () => {
  it("every case type names real legal-code ids", async () => {
    const { CASE_TYPES } = await import("../src/harness/director");
    const ids = new Set(LEGAL_CODE.map((r) => r.id));
    for (const t of CASE_TYPES) for (const c of t.codes) expect(ids.has(c), `${t.label}: ${c}`).toBe(true);
  });
  it("near-miss rule ids resolve; ambiguous or unknown ones don't", async () => {
    const { resolveRuleId } = await import("../src/engine/rules");
    expect(resolveRuleId("PC 459")).toBe("PC 459/460");
    expect(resolveRuleId("PC 532/487")).toBe("PC 532 / 487");
    expect(resolveRuleId("PC 242")).toBe("PC 240/242");
    expect(resolveRuleId("EC 767")).toBe("EC 765 / 767");
    expect(resolveRuleId("PC 459.5")).toBe("PC 459.5");
    expect(resolveRuleId("PC 187")).toBeUndefined();
    expect(resolveRuleId("")).toBeUndefined();
  });
  it("the generator runs on the largest tier, at low effort", async () => {
    const { TIER } = await import("../src/harness/models");
    expect(TIER.generator).toBe("complex");
    expect(director).toMatch(/tier: TIER\.generator, effort: "low"/);
  });
});

describe("L29: objections are few, chosen, and explained", () => {
  const claims = [
    { claim: "A", contradicts: false, why: "No note says A." },
    { claim: "B", contradicts: true, why: "The report says not-B." },
    { claim: "C", contradicts: false, why: "No one has said C." },
  ];
  it("the People object to at most two claims, contradictions first; the rest cost nothing", async () => {
    const { challengeClaims, newCareer, newProgress } = await import("../src/engine/game");
    const career = newCareer("T", "local_kid");
    const pr = newProgress(vance, career);
    const r = challengeClaims(vance, pr, career, claims, 4, () => 0.001);
    const challenged = r.results.filter((x) => x.challenged);
    expect(challenged.map((x) => x.claim)).toEqual(["B", "A"]);
    expect(r.results.find((x) => x.claim === "C")).toMatchObject({ challenged: false, caught: false });
    expect(pr.credibility).toBe(-2); // two caught, not three
    expect(r.results.every((x) => x.why)).toBe(true); // the reason travels with the claim
  });
  it("the courtroom lines give the ground, the ruling and the reason", async () => {
    const { objectionLines } = await import("../src/ui/words");
    const lines = (kind: "closing" | "cross", x: Parameters<typeof objectionLines>[1]) => objectionLines(kind, x, "DDA Kerr", "Judge Ochoa");
    const sustained = lines("closing", { ...claims[1], caught: true, challenged: true });
    expect(sustained[0]).toMatch(/misstating the evidence: B/);
    expect(sustained[1]).toMatch(/Sustained\. The report says not-B\./);
    const overruled = lines("closing", { ...claims[0], caught: false, challenged: true });
    expect(overruled[0]).toMatch(/facts not in evidence: A/);
    expect(overruled[1]).toMatch(/Overruled.*No note says A\./);
    expect(lines("cross", { ...claims[0], caught: true })[1]).toMatch(/Sustained\. No note says A\. Rephrase/);
  });
});

describe("L29: quoted claims read naturally mid-sentence", () => {
  it("lowercases a leading article or pronoun, keeps names", async () => {
    const { midSentence } = await import("../src/ui/words");
    expect(midSentence("The officer laughed at her.")).toBe("the officer laughed at her");
    expect(midSentence("Ruth never left the store")).toBe("Ruth never left the store");
  });
});


describe("L33: a queued save stays with the career that made it (#2)", () => {
  it("destination and data are fixed when the save is queued", async () => {
    const { ServerStore } = await import("../src/store/store");
    const real = globalThis.fetch;
    const puts: { url: string; body: string }[] = [];
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    let first = true;
    globalThis.fetch = (async (url: string, o?: RequestInit) => {
      if (first) { first = false; await held; }
      puts.push({ url: String(url), body: String(o?.body) });
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    try {
      const a = new ServerStore("player-aaaaaaaa");
      const state = { name: "Sam", money: 100 };
      const p1 = a.set("career", state);
      state.money = 200;
      const p2 = a.set("career", state);             // waits behind the slow first save
      state.money = 999;                              // later changes don't leak into it
      const b = new ServerStore("player-bbbbbbbb");   // the player switches sync codes
      const p3 = b.set("career", { name: "Other" });
      release();
      await Promise.all([p1, p2, p3]);
      const toA = puts.filter((x) => x.url.includes("player-aaaaaaaa"));
      expect(toA.map((x) => JSON.parse(x.body).money)).toEqual([100, 200]);
      expect(puts.filter((x) => x.url.includes("player-bbbbbbbb")).map((x) => JSON.parse(x.body).name)).toEqual(["Other"]);
    } finally { globalThis.fetch = real; }
  });
});

describe("L35: the validator reports malformed cases instead of throwing (#4)", () => {
  const base = () => JSON.parse(JSON.stringify(vance));
  it("difficulty out of range is an error", async () => {
    const { validateCase } = await import("../src/engine/validate");
    expect(validateCase({ ...base(), difficulty: 4 })).toContain("difficulty must be 1, 2 or 3.");
    expect(validateCase(base())).toEqual([]);
  });
  it("a null entry is an error the generator can repair", async () => {
    const { validateCase } = await import("../src/engine/validate");
    expect(validateCase({ ...base(), leads: [null] })).toContain("leads[0] must be an object.");
  });
  it("no corruption of any field makes it throw", async () => {
    const { validateCase } = await import("../src/engine/validate");
    const junk = [undefined, null, 42, "x", [], {}, [null]];
    let checked = 0;
    for (const k of ["characters", "evidence", "facts", "leads", "motions", "pleaTiers"]) {
      for (let i = 0; i < base()[k].length; i++) for (const field of Object.keys(base()[k][i])) for (const v of junk) {
        const c = base(); c[k][i][field] = v;
        expect(() => validateCase(c)).not.toThrow();
        checked++;
      }
    }
    for (const field of Object.keys(base())) for (const v of junk) {
      const c = base(); c[field] = v;
      expect(() => validateCase(c)).not.toThrow();
    }
    expect(checked).toBeGreaterThan(500);
  });
  it("the generator gets the errors and repairs on its second try", async () => {
    const { generateCase } = await import("../src/harness/director");
    const { newCareer } = await import("../src/engine/game");
    const prompts: string[] = [];
    const agent = { json: async (p: string) => { prompts.push(p); return prompts.length === 1 ? { ...base(), leads: [null] } : base(); } } as never;
    const cf = await generateCase(agent, newCareer("T", "local_kid"), base());
    expect(cf.title).toBe(vance.title);
    expect(prompts[1]).toContain("leads[0] must be an object.");
  });
});

describe("L36: every motion effect is checked by its kind (#9)", () => {
  const base = () => JSON.parse(JSON.stringify(vance));
  const withEffect = (effect: unknown) => { const c = base(); c.motions[0].effects = [effect]; return c; };
  it("a strength effect without an amount is an error naming the motion and effect", async () => {
    const { validateCase } = await import("../src/engine/validate");
    const c = withEffect({ kind: "strength" });
    expect(validateCase(c)).toContain(`motions[0] (${c.motions[0].id}) effects[0] (strength): amount must be a number.`);
  });
  it("jury amounts must be finite, suppress needs evidence, unknown kinds are errors", async () => {
    const { validateCase } = await import("../src/engine/validate");
    expect(validateCase(withEffect({ kind: "jury", amount: Infinity })).join()).toContain("(jury): amount must be a number.");
    expect(validateCase(withEffect({ kind: "jury", amount: "2" })).join()).toContain("(jury): amount must be a number.");
    expect(validateCase(withEffect({ kind: "suppress" })).join()).toContain("(suppress): evidenceId must be an evidence id.");
    expect(validateCase(withEffect({ kind: "dismiss" })).join()).toContain("kind must be one of");
    expect(validateCase(withEffect({ kind: "strength", amount: -6 }))).toEqual([]);
    expect(validateCase(withEffect({ kind: "reduce_charge" }))).toEqual([]);
  });
  it("a case that passes can never turn strength into NaN when its motions are granted", async () => {
    const { validateCase } = await import("../src/engine/validate");
    const { newCareer, newProgress, fileMotion, caseStrength } = await import("../src/engine/game");
    const c = withEffect({ kind: "strength" });
    expect(validateCase(c)).not.toEqual([]);
    const ok = base();
    expect(validateCase(ok)).toEqual([]);
    const career = newCareer("T", "local_kid");
    const pr = newProgress(ok, career);
    for (const m of ok.motions) fileMotion(ok, pr, career, m.id, 5, 1, () => 0.999);
    expect(Number.isFinite(caseStrength(ok, pr))).toBe(true);
  });
});

describe("L37: the verdict is committed once (#8)", () => {
  it("a second rollVerdict returns the first result and rolls nothing", async () => {
    const { newCareer, newProgress, rollVerdict } = await import("../src/engine/game");
    const career = newCareer("T", "local_kid");
    const pr = newProgress(vance, career);
    const first = rollVerdict(vance, pr, career, () => 0.999);
    const logged = pr.log.length;
    const second = rollVerdict(vance, pr, career, () => 0.001);
    expect(first.dice).not.toBeNull();
    expect(second.dice).toBeNull();
    expect(second.result).toBe(first.result);
    expect(pr.log.length).toBe(logged);
  });
});

describe("L38: the career and the open case are saved together (#7)", () => {
  /** A store in memory whose writes can be made to fail, like a server returning 500. */
  const memStore = () => {
    const data = new Map<string, string>();
    const s = {
      kind: "memory" as const, failing: false, data,
      async get<T>(k: string) { const v = data.get(k); return v ? (JSON.parse(v) as T) : null; },
      async set(k: string, v: unknown) { if (s.failing) throw new Error("save failed: 500"); data.set(k, JSON.stringify(v)); },
      async remove(k: string) { data.delete(k); },
    };
    return s;
  };
  const setup = async () => {
    const { newCareer, newProgress, takeCase } = await import("../src/engine/game");
    const { gameSave, GAME_KEY, restoreGame } = await import("../src/store/snapshot");
    return { newCareer, newProgress, takeCase, gameSave, GAME_KEY, restoreGame };
  };

  it("a failed save after taking a case reloads the career from before it, with the case on the board", async () => {
    const { newCareer, newProgress, takeCase, gameSave, GAME_KEY, restoreGame } = await setup();
    const store = memStore();
    await store.set(`case-${vance.id}`, vance);
    const career = newCareer("T", "local_kid");
    career.board = [vance.id];
    await store.set(GAME_KEY, gameSave(career, null));
    takeCase(vance, career);
    const pr = newProgress(vance, career);
    store.failing = true;
    await expect(store.set(GAME_KEY, gameSave(career, pr))).rejects.toThrow();
    store.failing = false;
    const g = await restoreGame(store, {});
    expect(g.career!.board).toEqual([vance.id]);
    expect(g.career!.activeCaseId).toBeUndefined();
    expect(g.pr).toBeNull();
  });

  it("a successful save reloads the open case with its progress", async () => {
    const { newCareer, newProgress, takeCase, gameSave, GAME_KEY, restoreGame } = await setup();
    const store = memStore();
    await store.set(`case-${vance.id}`, vance);
    const career = newCareer("T", "local_kid");
    career.board = [vance.id];
    takeCase(vance, career);
    const pr = newProgress(vance, career);
    pr.blocksLeft = 1;
    await store.set(GAME_KEY, gameSave(career, pr));
    const g = await restoreGame(store, {});
    expect(g.career!.activeCaseId).toBe(vance.id);
    expect(g.pr!.caseId).toBe(vance.id);
    expect(g.pr!.blocksLeft).toBe(1);
  });

  it("an older save whose progress write failed reopens the case instead of losing it", async () => {
    const { newCareer, takeCase, restoreGame } = await setup();
    const store = memStore();
    await store.set(`case-${vance.id}`, vance);
    const career = newCareer("T", "local_kid");
    career.board = [vance.id];
    takeCase(vance, career);
    await store.set("career", career);              // the old format: career saved, progress-<id> never was
    const g = await restoreGame(store, {});
    expect(g.career!.activeCaseId).toBe(vance.id);
    expect(g.pr!.caseId).toBe(vance.id);
    expect(g.pr!.phase).toBe("intake");
  });

  it("older saves with progress still load", async () => {
    const { newCareer, newProgress, takeCase, restoreGame } = await setup();
    const store = memStore();
    await store.set(`case-${vance.id}`, vance);
    const career = newCareer("T", "local_kid");
    takeCase(vance, career);
    const pr = newProgress(vance, career); pr.blocksLeft = 2;
    await store.set("career", career); await store.set(`progress-${vance.id}`, pr);
    const g = await restoreGame(store, {});
    expect(g.pr!.blocksLeft).toBe(2);
  });

  it("progress for a case that isn't open is never saved with the career", async () => {
    const { newCareer, newProgress, gameSave } = await setup();
    const career = newCareer("T", "local_kid");
    expect(gameSave(career, newProgress(vance, career)).progress).toBeNull();
  });
});

describe("L39: released records can be found and reviewed", () => {
  const setup = async () => {
    const g = await import("../src/engine/game");
    const career = g.newCareer("T", "local_kid"); career.money = 5000;
    const pr = g.newProgress(vance, career);
    return { g, career, pr };
  };
  it("a release files a records document with everything the records show, even facts already known", async () => {
    const { g, career, pr } = await setup();
    g.followLead(vance, pr, career, "maintenance");
    pr.foundFacts.push("f_camera_log");                 // already known some other way
    const r = g.releaseRecords(vance, pr, career, "maintenance", 4, () => 0.999);
    expect(r.released).toBe(true);
    expect(r.found).toEqual([]);                         // nothing new...
    const docs = g.releasedRecords(vance, pr);
    expect(docs).toHaveLength(1);                        // ...but the records are still there to read
    expect(docs[0].title).toBe("Released records: Store's camera maintenance log");
    expect(docs[0].body).toContain(vance.facts.find((f) => f.id === "f_camera_log")!.text);
  });
  it("a denied request files nothing", async () => {
    const { g, career, pr } = await setup();
    g.followLead(vance, pr, career, "maintenance");
    g.releaseRecords(vance, pr, career, "maintenance", 1, () => 0.999);
    expect(g.releasedRecords(vance, pr)).toEqual([]);
  });
  it("older saves get the missing records document once", async () => {
    const { g, career, pr } = await setup();
    g.followLead(vance, pr, career, "maintenance");
    pr.sealed = []; pr.foundFacts.push("f_camera_log");   // released before L39: no document
    expect(g.fileMissingRecords(vance, pr)).toBe(1);
    expect(g.fileMissingRecords(vance, pr)).toBe(0);
  });
  it("the investigator is told which records the lawyer has and which are sealed", async () => {
    const { g, career, pr } = await setup();
    const { investigate } = await import("../src/harness/director");
    g.followLead(vance, pr, career, "maintenance");
    g.releaseRecords(vance, pr, career, "maintenance", 4, () => 0.999);
    g.followLead(vance, pr, career, "footage");
    let prompt = "";
    const spy = { json: async (p: string) => { prompt = p; return { kind: "none", plausible: false, narration: "x" }; } } as never;
    await investigate(spy, vance, pr, career, "Let me watch the footage again");
    expect(prompt).toContain("RECORDS THE LAWYER ALREADY HAS");
    expect(prompt).toContain("Released records: Store's camera maintenance log");
    expect(prompt).toContain("STILL SEALED AT THE COURT");
    expect(prompt).toContain("Subpoena the store's surveillance footage");
  });
});

// ---------- GitHub issues #13-#18 (Dec 11 playthrough) ----------

import * as g from "../src/engine/game";
import { evaluate, peopleCross, peopleDirect, characterTurn, investigate, castText } from "../src/harness/director";
import flowSrc from "../src/ui/flow.ts?raw";
import motionsSrc from "../src/ui/screens/motions.ts?raw";
import type { Agent, CallOpts, Msg } from "../src/harness/agent";

/** Records every prompt, answers like MockAgent. */
class Spy implements Agent {
  readonly mode = "mock" as const;
  prompts: string[] = [];
  private mock = new MockAgent();
  private see(i: string | Msg[]) { this.prompts.push(typeof i === "string" ? i : JSON.stringify(i)); }
  text(i: string | Msg[], o: CallOpts) { this.see(i); return this.mock.text(i, o); }
  json<T>(i: string | Msg[], o: CallOpts) { this.see(i); return this.mock.json<T>(i, o); }
}
const fresh = () => { const career = g.newCareer("Test", "local_kid"); return { career, pr: g.newProgress(vance, career) }; };
const CONFESSION = "I pushed him to get out the door";
const suppress = (pr: ReturnType<typeof fresh>["pr"]) => {
  pr.suppressed.push("ev_statement");
  g.addDoc(pr, "ruling", "Ruling: Motion to suppress the station statement", "Judge: Granted.\n\nORDER: GRANTED. Defendant's signed statement is suppressed.");
};

describe("L40: a granted suppression motion reaches every later phase (#13)", () => {
  it("the People's file no longer carries the suppressed statement's words", () => {
    const { pr } = fresh(); suppress(pr);
    expect(g.prosecutionFileText(vance, pr)).not.toContain(CONFESSION);
    expect(g.prosecutionFileText(vance)).toContain(CONFESSION); // the original file is unchanged
  });
  it("the People's direct and cross are written from the file without it", async () => {
    const { pr } = fresh(); suppress(pr);
    const a = new Spy();
    await peopleDirect(a, vance, pr, "doyle");
    await peopleCross(a, vance, pr, "ruth", { harmful: [], weakness: null, impeached: false } as never, "");
    for (const p of a.prompts) { expect(p).toMatch(/SUPPRESSED BY THE COURT/); expect(p.split("SUPPRESSED BY THE COURT")[0]).not.toContain(CONFESSION); }
  });
  it("a witness on the stand is told the ruling", async () => {
    const { career, pr } = fresh(); suppress(pr);
    const conv = g.startConversation(vance, pr, "doyle", "cross");
    if (typeof conv === "string") throw new Error(conv);
    const a = new Spy();
    await characterTurn(a, vance, pr, career, conv, "Officer, did you question her first?", () => {}, () => {});
    expect(a.prompts.join("\n")).toMatch(/SUPPRESSED BY THE COURT/);
  });
  it("every scorer sees the ruling as a fact of the case (plea counter, closing)", async () => {
    const { pr } = fresh(); suppress(pr);
    const a = new Spy();
    await evaluate(a, vance, pr, "counter", "counter", "The statement was suppressed, so you can't prove force.");
    await evaluate(a, vance, pr, "closing", "closing", "Members of the jury, there is no proof she pushed anyone.");
    for (const p of a.prompts) expect(p).toMatch(/COURT RULINGS ALREADY MADE[\s\S]*suppress the station statement: GRANTED/);
  });
});

describe("L41: everything said on the stand is in the trial record (#14)", () => {
  it("the People's direct and the defense's cross are in evidence, without record_statement", () => {
    const { pr } = fresh();
    const conv = g.startConversation(vance, pr, "briggs", "cross");
    if (typeof conv === "string") throw new Error(conv);
    g.addLine(conv, { kind: "counsel" }, "What happened at the door?");
    g.addLine(conv, { kind: "character", id: "briggs" }, "She shoved me.");
    g.addLine(conv, { kind: "player" }, "You grabbed her first, didn't you?");
    g.addLine(conv, { kind: "character", id: "briggs" }, "I put a hand out to stop her, that's it.");
    const t = g.trialRecord(vance, pr).inEvidence.find((b) => b.kind === "testimony");
    expect(t?.title).toMatch(/Briggs/);
    expect(t?.text).toContain("I put a hand out to stop her");
  });
  it("an interview is not testimony", () => {
    const { pr } = fresh();
    const conv = g.startConversation(vance, pr, "teo", "interview");
    if (typeof conv === "string") throw new Error(conv);
    g.addLine(conv, { kind: "character", id: "teo" }, "He grabbed her collar.");
    expect(g.trialRecord(vance, pr).inEvidence.some((b) => b.kind === "testimony")).toBe(false);
  });
  it("the closing scorer is told that testimony is in evidence", async () => {
    const { pr } = fresh();
    const conv = g.startConversation(vance, pr, "doyle", "cross");
    if (typeof conv === "string") throw new Error(conv);
    g.addLine(conv, { kind: "character", id: "doyle" }, "Yes, I questioned her before the warning.");
    const a = new Spy();
    await evaluate(a, vance, pr, "closing", "closing", "Officer Doyle admitted she questioned her before the warning.");
    expect(a.prompts[0]).toMatch(/IN EVIDENCE[^\n]*Testimony of[\s\S]*Testimony of Officer Lena Doyle on the stand: [^\n]*questioned her before the warning/);
  });
});

describe("L43: the plea offer and its checker stay inside this case (#15)", () => {
  it("the offer is written from the People's file", () => {
    expect(flowSrc).toMatch(/makeOffer[\s\S]*prosecutionFileText\(c, p\)[\s\S]*Mention only facts from the file/);
  });
  it("the charge summary (her age) counts as on the record", async () => {
    const { pr } = fresh();
    const a = new Spy();
    await evaluate(a, vance, pr, "counter", "counter", "My client is a 61-year-old first offender.");
    expect(a.prompts[0]).toMatch(/\[file\] The People's discovery file, charge summary: [^\n]*Ruth Vance, 61/);
  });
});

describe("L44: the header shows a ruling as soon as it lands (#16)", () => {
  it("motions redraw the header and the count after the ruling, and clear the filed text", () => {
    expect(motionsSrc).toMatch(/addDoc\(p, "ruling"[\s\S]*refreshHeader\(\)[\s\S]*motions-left[\s\S]*ta\.value = ""/);
  });
});

describe("L42: a subpoena always ends visibly (#17)", () => {
  it("an unmatched subpoena says the return came back empty", () => {
    const { career, pr } = fresh();
    const r = g.applyInvestigation(vance, pr, career, "Subpoena the store's alarm vendor invoices", { kind: "none", plausible: true, subpoena: true, narration: "The clerk issues a subpoena." });
    expect(r.inv.narration).toContain(g.EMPTY_RETURN_TEXT);
  });
  it("a matched one goes sealed to the court for release", () => {
    const { career, pr } = fresh();
    const r = g.applyInvestigation(vance, pr, career, "Subpoena the camera maintenance logs", { kind: "lead", id: "maintenance", narration: "The clerk issues a subpoena." });
    expect(r.inv.sealed).toBe("maintenance");
  });
  it("the investigator is asked whether it was a subpoena", async () => {
    const { career, pr } = fresh();
    const a = new Spy();
    await investigate(a, vance, pr, career, "Subpoena the camera repair logs");
    expect(a.prompts[0]).toMatch(/"subpoena": true\|false/);
  });
});

describe("L45: stage directions are third person for everyone (#18)", () => {
  it("the character card says so", async () => {
    const { career, pr } = fresh();
    const conv = g.startConversation(vance, pr, "doyle", "interview");
    if (typeof conv === "string") throw new Error(conv);
    const a = new Spy();
    await characterTurn(a, vance, pr, career, conv, "Officer, a minute?", () => {}, () => {});
    expect(a.prompts.join("\n")).toMatch(/THIRD person.*inside the asterisks/);
  });
});

describe("L46: the trial record holds only what was said on the stand (#20)", () => {
  it("a witness on the stand gets no record_statement tool, and the card doesn't ask for one", async () => {
    const { career, pr } = fresh();
    const conv = g.startConversation(vance, pr, "teo", "direct");
    if (typeof conv === "string") throw new Error(conv);
    let names: string[] = [];
    const a = new Spy();
    const text = a.text.bind(a);
    a.text = (i, o) => { names = (o.tools ?? []).map((t) => t.name); return text(i, o); };
    await characterTurn(a, vance, pr, career, conv, "Where were you standing?", () => {}, () => {});
    expect(names).toContain("reveal_fact");
    expect(names).not.toContain("record_statement");
    expect(a.prompts.join("\n")).not.toMatch(/call record_statement with/);
  });
  it("interviews still record statements", async () => {
    const { career, pr } = fresh();
    const conv = g.startConversation(vance, pr, "teo", "interview");
    if (typeof conv === "string") throw new Error(conv);
    const seen: string[] = [];
    await characterTurn(new Spy(), vance, pr, career, conv, "Where were you standing?", () => {}, (e) => { if (e.kind === "statement") seen.push(e.text); });
    expect(seen.length).toBe(1);
  });
  it("an agent's summary of court testimony (older saves) is not in evidence; the transcript is", () => {
    const { pr } = fresh();
    const conv = g.startConversation(vance, pr, "teo", "direct");
    if (typeof conv === "string") throw new Error(conv);
    g.addLine(conv, { kind: "player" }, "Where were you?");
    g.addLine(conv, { kind: "character", id: "teo" }, "By the register. He grabbed her collar and they went down.");
    g.recordStatement(vance, pr, "teo", "Teo testified he stood about 15 feet from the encounter.", true);
    const rec = g.trialRecord(vance, pr);
    const all = [...rec.inEvidence, ...rec.notInEvidence].map((b) => b.text).join("\n");
    expect(all).not.toContain("15 feet");
    expect(rec.inEvidence.find((b) => b.kind === "testimony")?.text).toContain("By the register");
  });
});

import styleCss from "../src/ui/style.css?inline";
describe("L47: the commentary score never overlaps its explanation (#21)", () => {
  it("the score doesn't shrink or wrap", () => {
    expect(styleCss).toMatch(/\.score \.big \{[^}]*flex: none[^}]*white-space: nowrap/);
  });
});

describe("L48: the People address the defense lawyer, not the judge (#22)", () => {
  it("the offer and the motion narration name who is who", () => {
    expect(flowSrc).toMatch(/makeOffer[\s\S]*castText\(c, k\)/);
    expect(director).toMatch(/narrateRuling[^\n]*career[\s\S]{0,200}castText\(cf, career\)/);
  });
  it("the cast line names the lawyer, the judge, and forbids the judge's name", () => {
    const { career } = fresh();
    const t = castText(vance, career);
    expect(t).toContain("the defense lawyer is Test");
    expect(t).toContain(`${vance.judge.name} is the judge`);
    expect(t).toMatch(/never by the judge's/);
  });
});
