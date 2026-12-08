import { describe, expect, it } from "vitest";
import vanceJson from "../content/cases/vance.json";
import {
  releaseRecords,
  acceptPlea, caseStrength, closeCase, counterPlea, fileMotion, findFact, followLead,
  newCareer, newProgress, pleaTierIndex, rollVerdict, scoreClosing, scoreOpening,
  startConversation, takeCase, tryReveal,
} from "../src/engine/game";
import { validateCase } from "../src/engine/validate";
import type { CaseFile } from "../src/engine/types";

const vance = vanceJson as unknown as CaseFile;
const fixed = (...vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };
// rng value v gives d20 = 1 + floor(v * 20)
const roll = (n: number) => (n - 1) / 20 + 0.001;

describe("case file", () => {
  it("handwritten case validates", () => {
    expect(validateCase(vance)).toEqual([]);
  });
  it("catches broken references", () => {
    const bad = structuredClone(vance);
    bad.facts[0].knownBy = ["nobody"];
    expect(validateCase(bad).join(" ")).toMatch(/unknown character/);
  });
});

describe("strength", () => {
  it("starts at the sum of weights and drops with findings", () => {
    const career = newCareer("Test", "fallen_star");
    const pr = newProgress(vance, career);
    expect(caseStrength(vance, pr)).toBe(80);
    findFact(vance, pr, "f_wet_floor");
    expect(caseStrength(vance, pr)).toBe(63); // guard 25->12.5, injury 10->5
    findFact(vance, pr, "f_took"); // damaging fact: the DA doesn't know it
    expect(caseStrength(vance, pr)).toBe(63);
  });
});

describe("reveal", () => {
  it("free facts open, guarded facts need trust or a check", () => {
    const career = newCareer("Test", "fallen_star");
    const pr = newProgress(vance, career);
    startConversation(vance, pr, "teo", "interview");
    expect(tryReveal(vance, pr, career, "teo", "f_wet_floor").ok).toBe(true);
    const fail = tryReveal(vance, pr, career, "teo", "f_grab", false, fixed(roll(2)));
    expect(fail.ok).toBe(false);
    expect(fail.dice).toBeDefined();
    // Second try in the same conversation does not roll again.
    expect(tryReveal(vance, pr, career, "teo", "f_grab", false, fixed(roll(20))).dice).toBeUndefined();
  });
  it("characters can't reveal what they don't know", () => {
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    expect(tryReveal(vance, pr, career, "briggs", "f_eli").ok).toBe(false);
  });
});

describe("full case", () => {
  it("plays from intake to verdict", () => {
    const career = newCareer("Test", "ex_cop");
    takeCase(vance, career);
    const pr = newProgress(vance, career);
    expect(career.money).toBe(750);
    const lead = followLead(vance, pr, career, "maintenance");
    expect(lead.sealed).toBe(true); // a subpoena: sealed at the court until released (D43)
    expect(releaseRecords(vance, pr, career, "maintenance", 4, () => 0.999).found.map((f) => f.id)).toEqual(["f_camera_log"]);
    findFact(vance, pr, "f_no_warning");
    const m = fileMotion(vance, pr, career, "m_suppress", 4, 2, fixed(roll(6)));
    expect(m.success).toBe(true); // bar 2 vs argument 4: target 5; 6 + 1 precedent + 2 ex-cop
    expect(pr.suppressed).toContain("ev_statement");
    expect(caseStrength(vance, pr)).toBe(55);
    expect(pleaTierIndex(vance, pr)).toBe(1);
    counterPlea(vance, pr, career, 5, fixed(roll(15)));
    expect(pleaTierIndex(vance, pr)).toBe(2);
    scoreOpening(pr, 4);
    scoreClosing(pr, 5);
    const v = rollVerdict(vance, pr, career, fixed(roll(14)));
    expect(["acquittal", "lesser", "hung", "guilty"]).toContain(v.result.outcome);
    closeCase(vance, pr, career);
    expect(career.closed).toHaveLength(1);
  });
  it("a plea closes the case", () => {
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    const r = acceptPlea(vance, pr);
    expect(r.outcome).toBe("plea");
    expect(r.text).toMatch(/robbery/);
  });
});

describe("open-ended play", () => {
  it("investigation decisions are checked by the engine", async () => {
    const { applyInvestigation, knownCharacters, recordStatement, motionForClass } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    expect(knownCharacters(vance, pr).map((c) => c.id)).not.toContain("teo");
    applyInvestigation(vance, pr, career, "who else worked that night?", { kind: "person", id: "teo", narration: "x" });
    expect(knownCharacters(vance, pr).map((c) => c.id)).toContain("teo");
    const before = pr.blocksLeft;
    applyInvestigation(vance, pr, career, "search the guard's house", { kind: "none", plausible: false, narration: "x" });
    expect(pr.blocksLeft).toBe(before);
    applyInvestigation(vance, pr, career, "check the floor", { kind: "lead", id: "scene", narration: "x" });
    expect(pr.foundFacts).toContain("f_wet_floor");
    expect(recordStatement(vance, pr, "teo", "Teo says the floor was still wet at 9:40.").ok).toBe(true);
    expect(boardItemsCount(pr)).toBe(1);
    const unmatched = motionForClass(vance, pr, { matchedId: null, title: "Motion for a pony", rule: "CALCRIM 220", bar: 5, barReason: "" });
    expect(unmatched.effects.some((e) => e.kind === "suppress" || e.kind === "reduce_charge")).toBe(false);
    const matched = motionForClass(vance, pr, { matchedId: "m_dismiss", title: "x", rule: "PC 995", bar: 4, barReason: "" });
    expect(matched.id).toBe("m_dismiss");
  });
});

function boardItemsCount(pr: { statements?: unknown[] }) { return pr.statements?.length ?? 0; }

describe("argument gate", () => {
  it("a nonsense argument can't win even on a natural 20", () => {
    const career = newCareer("Test", "fallen_star");
    const pr = newProgress(vance, career);
    findFact(vance, pr, "f_no_warning");
    expect(fileMotion(vance, pr, career, "m_suppress", 1, 1, fixed(roll(20))).success).toBe(false);
    expect(pr.suppressed).not.toContain("ev_statement");
  });
  it("a strong argument on an easy motion usually wins", () => {
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    findFact(vance, pr, "f_no_warning");
    // Bar 3 vs argument 4: target 8, Precedent 0, so an 8 or better (65%)
    expect(fileMotion(vance, pr, career, "m_suppress", 4, 3, fixed(roll(8))).success).toBe(true);
    expect(fileMotion(vance, newProgress(vance, career), career, "m_suppress", 4, 3, fixed(roll(7))).success).toBe(false);
  });
  it("an excellent argument can still miss a very high bar, and a fair one can clear a low bar", async () => {
    const { motionTarget, legalBar, motionForClass } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    expect(motionTarget(pr, career, 5, 5)).toBe(11);
    expect(motionTarget(pr, career, 1, 3)).toBe(5);
    // A real opening with nothing in the notes behind it: the bar rises a step.
    const m = motionForClass(vance, pr, { matchedId: "m_suppress", title: "x", rule: "Miranda", bar: 2, barReason: "" });
    expect(legalBar(vance, pr, m, 2)).toBe(3);
    findFact(vance, pr, "f_no_warning");
    expect(legalBar(vance, pr, m, 2)).toBe(2);
  });
});

describe("bluffing", () => {
  it("sustained objections cost score and credibility; contradictions are sustained without a roll", async () => {
    const { challengeClaims, motionTarget } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    const dcBefore = motionTarget(pr, career, 3, 3);
    const r = challengeClaims(vance, pr, career, [
      { claim: "the camera footage shows the guard grabbing her", contradicts: false },
      { claim: "Ruth never had the pills", contradicts: true },
    ], 4, fixed(roll(2)));
    expect(r.results.map((x) => x.caught)).toEqual([true, true]);
    expect(r.score).toBe(2);
    expect(pr.credibility).toBe(-2);
    expect(motionTarget(pr, career, 3, 3)).toBe(dcBefore + 4);
  });
  it("the judge can overrule an objection to an unsupported claim", async () => {
    const { challengeClaims } = await import("../src/engine/game");
    const career = newCareer("Test", "ex_cop");
    const pr = newProgress(vance, career);
    const r = challengeClaims(vance, pr, career, [{ claim: "x", contradicts: false }], 4, fixed(roll(19)));
    expect(r.results[0].caught).toBe(false);
    expect(r.score).toBe(4);
  });
});

describe("opening promises", () => {
  it("unkept promises the prosecutor presses cost jury mood, at most two of them", async () => {
    const { brokenPromises } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    pr.juryMood = 2;
    const r = brokenPromises(pr, ["a", "b", "c"].map((claim) => ({ claim, contradicts: false })));
    expect(r.map((x) => x.caught)).toEqual([true, true, false]);
    expect(pr.juryMood).toBe(0);
  });
});

describe("D42: discovery has no time limit", () => {
  it("interviews, leads and dead ends never run out of time", async () => {
    const { applyInvestigation, startConversation } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    career.money = 10_000;
    const pr = newProgress(vance, career);
    pr.blocksLeft = 0; // even an old save that ran out
    for (let i = 0; i < 20; i++) expect(typeof startConversation(vance, pr, "priya", "interview")).toBe("object");
    for (let i = 0; i < 20; i++) expect(applyInvestigation(vance, pr, career, "canvass the block", { kind: "none", plausible: true, narration: "x" }).error).toBeUndefined();
    const lead = vance.leads[0];
    const before = career.money;
    const r = applyInvestigation(vance, pr, career, "do it", { kind: "lead", id: lead.id, narration: "x" }, () => 0.999);
    expect(r.error).toBeUndefined();
    expect(r.inv.blocks).toBe(0);
    expect(career.money).toBe(before - lead.money);
  });
});

describe("D43: subpoenaed records go sealed to the court", () => {
  it("a subpoena lead finds nothing until the judge releases it", async () => {
    const { applyInvestigation, releaseRecords, sealedLeads } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    const r = applyInvestigation(vance, pr, career, "subpoena the camera maintenance log", { kind: "lead", id: "maintenance", narration: "x" });
    expect(r.found).toEqual([]);
    expect(r.inv.sealed).toBe("maintenance");
    expect(pr.foundFacts).not.toContain("f_camera_log");
    expect(sealedLeads(vance, pr).map((l) => l.id)).toEqual(["maintenance"]);
    // D45: one roll in chambers. A baseless request can't win; a denied one may be renewed once.
    const weak = releaseRecords(vance, pr, career, "maintenance", 1, () => 0.999);
    expect(weak.released).toBe(false);
    expect(weak.dice?.success).toBe(false);
    expect(pr.foundFacts).not.toContain("f_camera_log");
    const ok = releaseRecords(vance, pr, career, "maintenance", 4, () => 0.999);
    expect(ok.released).toBe(true);
    expect(ok.found.map((f) => f.id)).toEqual(["f_camera_log"]);
    expect(pr.sealed).toEqual([]);
    expect(releaseRecords(vance, pr, career, "maintenance", 5).error).toBeTruthy(); // nothing left to release
  });
  it("D45: two tries at most, and most fair requests go through", async () => {
    const { applyInvestigation, releaseRecords, canRequestRelease, motionTarget } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    applyInvestigation(vance, pr, career, "subpoena the log", { kind: "lead", id: "maintenance", narration: "x" });
    expect(releaseRecords(vance, pr, career, "maintenance", 3, () => 0).released).toBe(false);
    expect(canRequestRelease(pr, "maintenance")).toBe(true);
    expect(releaseRecords(vance, pr, career, "maintenance", 3, () => 0).released).toBe(false);
    expect(canRequestRelease(pr, "maintenance")).toBe(false);
    expect(releaseRecords(vance, pr, career, "maintenance", 5, () => 0.999).error).toMatch(/won't revisit/);
    // Realistic odds (D45): a bare but plausible request (2/5) needs about an 8, a reasoned one (4/5) about a 2.
    const { RELEASE_BAR } = await import("../src/engine/rules");
    expect(motionTarget(pr, career, RELEASE_BAR, 2)).toBeLessThanOrEqual(9);
    expect(motionTarget(pr, career, RELEASE_BAR, 4)).toBeLessThanOrEqual(3);
  });
  it("leads that aren't subpoenas still find their facts at once", async () => {
    const { applyInvestigation } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    const r = applyInvestigation(vance, pr, career, "walk the exit", { kind: "lead", id: "scene", narration: "x" });
    expect(r.found.map((f) => f.id)).toEqual(["f_wet_floor"]);
    expect(r.inv.sealed).toBeUndefined();
  });
  it("the validator rejects a non-boolean subpoena flag", () => {
    const c = JSON.parse(JSON.stringify(vance)); c.leads[0].subpoena = "yes";
    expect(validateCase(c).join()).toContain("subpoena must be true or false");
    expect(validateCase(vance)).toEqual([]);
  });
});
