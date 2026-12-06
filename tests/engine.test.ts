import { describe, expect, it } from "vitest";
import vanceJson from "../content/cases/vance.json";
import {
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
    expect(lead.found.map((f) => f.id)).toEqual(["f_camera_log"]);
    findFact(vance, pr, "f_no_warning");
    const m = fileMotion(vance, pr, career, "m_suppress", 4, fixed(roll(12)));
    expect(m.success).toBe(true); // 12 + 1 precedent + 2 arg + 2 ex-cop = 17 vs 12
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
    const unmatched = motionForClass(vance, pr, { matchedId: null, title: "Motion for a pony", rule: "CALCRIM 220", merit: 0 });
    expect(unmatched.effects).toEqual([]);
    const matched = motionForClass(vance, pr, { matchedId: "m_dismiss", title: "x", rule: "PC 995", merit: 3 });
    expect(matched.id).toBe("m_dismiss");
  });
});

function boardItemsCount(pr: { statements?: unknown[] }) { return pr.statements?.length ?? 0; }

describe("argument gate", () => {
  it("a nonsense argument can't win even on a natural 20", () => {
    const career = newCareer("Test", "fallen_star");
    const pr = newProgress(vance, career);
    findFact(vance, pr, "f_no_warning");
    expect(fileMotion(vance, pr, career, "m_suppress", 1, fixed(roll(20))).success).toBe(false);
    expect(pr.suppressed).not.toContain("ev_statement");
  });
  it("a strong argument on an easy motion usually wins", () => {
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    findFact(vance, pr, "f_no_warning");
    // DC 12; Precedent 0 + Strong +4: needs an 8 or better (65%)
    expect(fileMotion(vance, pr, career, "m_suppress", 4, fixed(roll(8))).success).toBe(true);
  });
});

describe("bluffing", () => {
  it("caught bluffs cost score and credibility; contradictions are always caught", async () => {
    const { challengeClaims, motionDC } = await import("../src/engine/game");
    const career = newCareer("Test", "local_kid");
    const pr = newProgress(vance, career);
    const dcBefore = motionDC(vance, pr, career, "m_suppress");
    const r = challengeClaims(vance, pr, career, [
      { claim: "the camera footage shows the guard grabbing her", contradicts: false },
      { claim: "Ruth never had the pills", contradicts: true },
    ], 4, fixed(roll(19)));
    expect(r.results.map((x) => x.caught)).toEqual([true, true]);
    expect(r.score).toBe(2);
    expect(pr.credibility).toBe(-2);
    expect(motionDC(vance, pr, career, "m_suppress")).toBe(dcBefore + 4);
  });
  it("a bluff can slip past", async () => {
    const { challengeClaims } = await import("../src/engine/game");
    const career = newCareer("Test", "ex_cop");
    const pr = newProgress(vance, career);
    const r = challengeClaims(vance, pr, career, [{ claim: "x", contradicts: false }], 4, fixed(roll(2)));
    expect(r.results[0].caught).toBe(false);
    expect(r.score).toBe(4);
  });
});
