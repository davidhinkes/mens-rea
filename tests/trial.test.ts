import { describe, expect, it } from "vitest";
import vanceJson from "../content/cases/vance.json";
import {
  addLine, admitFact, caseStrength, eligibleDefenseWitnesses, fileWitnessList, harmInCourt, needsSubpoena,
  newCareer, newProgress, prosecutionCross, scoreClosing, scoreCross, scoreDirect, scoreOpening, startConversation,
} from "../src/engine/game";
import type { CaseFile } from "../src/engine/types";

const vance = vanceJson as unknown as CaseFile;
const fixed = (...vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };
const roll = (n: number) => (n - 1) / 20 + 0.001;
const setup = () => { const career = newCareer("Test", "local_kid"); return { career, pr: newProgress(vance, career) }; };
const interview = (pr: ReturnType<typeof setup>["pr"], id: string) => {
  const conv = startConversation(vance, pr, id, "interview");
  if (typeof conv === "string") throw new Error(conv);
  addLine(conv, { kind: "player" }, "Tell me what you saw.");
};

describe("L4: trial arguments", () => {
  it("a strong defense argument weakens the People's case, a weak one strengthens it", () => {
    const { pr } = setup();
    const base = caseStrength(vance, pr);
    scoreOpening(pr, 5); scoreCross(pr, 4); scoreClosing(pr, 5);
    expect(caseStrength(vance, pr)).toBeLessThan(base);
    const b = setup().pr;
    scoreClosing(b, 1);
    expect(caseStrength(vance, b)).toBeGreaterThan(base);
  });
});

describe("defense witnesses", () => {
  it("the client can always be called; others only once interviewed", () => {
    const { pr } = setup();
    expect(eligibleDefenseWitnesses(vance, pr).map((c) => c.id)).toEqual(["ruth"]);
    pr.contacts = ["teo"];
    expect(eligibleDefenseWitnesses(vance, pr).map((c) => c.id)).toEqual(["ruth"]);
    interview(pr, "teo");
    expect(eligibleDefenseWitnesses(vance, pr).map((c) => c.id).sort()).toEqual(["ruth", "teo"]);
  });
  it("prosecution witnesses and unfound people can't be listed; at most 3", () => {
    const { pr } = setup();
    expect(fileWitnessList(vance, pr, ["briggs"])).toMatch(/interviewed/);
    expect(fileWitnessList(vance, pr, ["teo"])).toMatch(/interviewed/);
    pr.contacts = ["teo", "priya"];
    interview(pr, "teo"); interview(pr, "priya");
    expect(fileWitnessList(vance, pr, ["ruth", "teo", "priya", "doyle"])).toMatch(/at most 3/);
    expect(fileWitnessList(vance, pr, ["ruth", "teo", "priya"])).toBeNull();
    expect(pr.defenseWitnesses).toEqual(["ruth", "teo", "priya"]);
  });
  it("a reluctant witness needs a subpoena; the client never does", () => {
    const { pr } = setup();
    pr.attitudes.priya = -1; pr.attitudes.ruth = -2;
    expect(needsSubpoena(vance, pr, "priya")).toBe(true);
    expect(needsSubpoena(vance, pr, "ruth")).toBe(false);
  });
  it("testimony to a known helpful fact counts once", () => {
    const { pr } = setup();
    pr.foundFacts.push("f_grab");
    const s0 = caseStrength(vance, pr);
    expect(admitFact(vance, pr, "teo", "f_grab")).toBe(true);
    expect(admitFact(vance, pr, "teo", "f_grab")).toBe(false);
    expect(admitFact(vance, pr, "teo", "f_took")).toBe(false); // hurts the defense: not admitted
    expect(caseStrength(vance, pr)).toBe(s0 - 3);
  });
  it("if the client testifies, the People's cross brings out what hurts her", () => {
    const { pr } = setup();
    const s0 = caseStrength(vance, pr);
    const plan = prosecutionCross(vance, pr, "ruth", fixed(roll(20)));
    expect(plan.harmful.map((f) => f.id)).toEqual(["f_took"]);
    expect(plan.impeached).toBe(false);
    expect(pr.foundFacts).toContain("f_took");
    expect(caseStrength(vance, pr)).toBe(s0 + 8);
    expect(prosecutionCross(vance, pr, "ruth").harmful).toEqual([]); // once only
    expect(harmInCourt(vance, pr, "ruth", "f_took")).toBe(false);
  });
  it("a witness who cracks on cross loses part of what they gave", () => {
    const { pr } = setup();
    scoreDirect(pr, "teo", 5); // −6 to the People's case
    const s1 = caseStrength(vance, pr);
    const plan = prosecutionCross(vance, pr, "teo", fixed(roll(2)));
    expect(plan.dice?.success).toBe(false);
    expect(plan.impeached).toBe(true);
    expect(caseStrength(vance, pr)).toBe(s1 + 3);
    expect(pr.juryMood).toBe(-1);
    expect(pr.testimony?.teo.done).toBe(true);
  });
  it("a direct exam starts with its question budget", () => {
    const { pr } = setup();
    const conv = startConversation(vance, pr, "teo", "direct");
    expect(typeof conv !== "string" && conv.questionsLeft).toBeUndefined(); // no limit (D35)
  });
});

describe("L4: scorers report exactly what they applied", () => {
  it("the Effect matches the change in strength and jury mood", () => {
    for (const [fn, score] of [[scoreOpening, 5], [scoreOpening, 1], [scoreCross, 4], [scoreClosing, 2]] as const) {
      const { pr } = setup();
      pr.juryMood = 1;
      const s0 = caseStrength(vance, pr), j0 = pr.juryMood;
      const e = fn(pr, score);
      expect(caseStrength(vance, pr) - s0).toBe(e.strength);
      expect(pr.juryMood - j0).toBe(e.jury); // clamped: a +2 opening from mood 1 reports +1
    }
    const { pr } = setup();
    const e = scoreDirect(pr, "teo", 4);
    expect(e.strength).toBe(-3);
    expect(pr.testimony?.teo.shift).toBe(-3);
  });
});

describe("D32: talks are remembered", () => {
  it("earlier talks are the ones that went somewhere, oldest first, not counting the stand", async () => {
    const { earlierTalks } = await import("../src/engine/game");
    const { pr } = setup();
    pr.contacts = ["teo"];
    interview(pr, "teo");
    const empty = startConversation(vance, pr, "teo", "interview"); // opened and left without a word
    interview(pr, "teo");
    const now = startConversation(vance, pr, "teo", "interview");
    startConversation(vance, pr, "teo", "direct");
    if (typeof now === "string" || typeof empty === "string") throw new Error();
    const got = earlierTalks(pr, "teo", now.id);
    expect(got).toHaveLength(2);
    expect(got.every((c) => c.context === "interview" && c.id !== empty.id)).toBe(true);
  });
  it("each line is filed to Documents once", async () => {
    const { takeUnfiled } = await import("../src/engine/game");
    const { pr } = setup();
    const conv = startConversation(vance, pr, "ruth", "intake");
    if (typeof conv === "string") throw new Error(conv);
    addLine(conv, { kind: "player" }, "Hello."); addLine(conv, { kind: "character", id: "ruth" }, "Hi.");
    expect(takeUnfiled(conv)).toHaveLength(2);
    expect(takeUnfiled(conv)).toHaveLength(0);
    addLine(conv, { kind: "player" }, "One more thing.");
    expect(takeUnfiled(conv).map((l) => l.text)).toEqual(["One more thing."]);
  });
});

describe("D36: the People call their witnesses in order", () => {
  it("next witness is the first who hasn't testified; a waived cross moves on; then the People rest", async () => {
    const { nextPeoplesWitness, waiveCross, newCareer, newProgress } = await import("../src/engine/game");
    const vance = vanceJson as unknown as CaseFile;
    const pr = newProgress(vance, newCareer("T", "local_kid"));
    const order = vance.characters.filter((c) => c.testifies).map((c) => c.id);
    expect(nextPeoplesWitness(vance, pr)?.id).toBe(order[0]);
    for (const id of order) { expect(nextPeoplesWitness(vance, pr)?.id).toBe(id); waiveCross(pr, id); }
    expect(nextPeoplesWitness(vance, pr)).toBeUndefined();
  });
});

describe("D35: no question limit in court", () => {
  it("a cross or direct starts with no count", async () => {
    const { startConversation, newCareer, newProgress } = await import("../src/engine/game");
    const vance = vanceJson as unknown as CaseFile;
    const pr = newProgress(vance, newCareer("T", "local_kid"));
    const conv = startConversation(vance, pr, "briggs", "cross");
    expect(typeof conv !== "string" && conv.questionsLeft).toBeUndefined();
  });
});

describe("D37: falling short costs less than clearing the bar earns", () => {
  it("a 2 hurts half as much as a 4 helps, in the right direction (L4)", async () => {
    const { swing, argumentRollMod } = await import("../src/engine/game");
    expect(swing(4, 6)).toBe(-6);       // helps the defense
    expect(swing(2, 6)).toBe(3);        // hurts, but half
    expect(swing(3, 6)).toBe(0);
    expect(Math.abs(argumentRollMod(2))).toBeLessThan(argumentRollMod(4));
  });
});

describe("D39: exhibits and the trial record", () => {
  const setup = async () => {
    const g = await import("../src/engine/game");
    const vance = vanceJson as unknown as CaseFile;
    const career = g.newCareer("T", "local_kid");
    const pr = g.newProgress(vance, career);
    pr.foundFacts = ["f_briggs_prior", "f_grab", "f_camera_log"];
    return { g, vance, career, pr };
  };
  it("only records found in discovery can be exhibits; witnesses' knowledge can't", async () => {
    const { g, vance, pr } = await setup();
    expect(g.exhibitCandidates(vance, pr).map((f) => f.id).sort()).toEqual(["f_briggs_prior", "f_camera_log"]);
    expect(g.fileWitnessList(vance, pr, [], ["f_grab"])).toMatch(/records you've found/);
    expect(g.fileWitnessList(vance, pr, [], ["f_wet_floor"])).toMatch(/records you've found/); // not found yet
    expect(g.fileWitnessList(vance, pr, [], ["f_briggs_prior"])).toBeNull();
    expect(pr.exhibits).toEqual(["f_briggs_prior"]);
  });
  it("D44: a listed exhibit comes into evidence when the list is filed, and helps the defense (L4)", async () => {
    const { g, vance, pr } = await setup();
    const ids = () => g.trialRecord(vance, pr).inEvidence.map((b) => b.id);
    expect(ids()).not.toContain("f_briggs_prior");
    const before = pr.strengthShift;
    g.fileWitnessList(vance, pr, [], ["f_briggs_prior"]);
    expect(ids()).toContain("f_briggs_prior");
    expect(pr.exhibitRulings).toEqual({ f_briggs_prior: true });
    expect(pr.strengthShift).toBeLessThan(before); // weaker People's case
    const after = pr.strengthShift;
    expect(g.admitExhibits(pr)).toEqual([]);         // once only
    expect(pr.strengthShift).toBe(after);
    expect(ids()).not.toContain("f_camera_log");     // found but not listed: stays out
  });
  it("D44: an exhibit excluded in an older save stays excluded", async () => {
    const { g, vance, pr } = await setup();
    pr.exhibits = ["f_camera_log"]; pr.exhibitRulings = { f_camera_log: false };
    const before = pr.strengthShift;
    expect(g.admitExhibits(pr)).toEqual([]);
    expect(pr.strengthShift).toBe(before);
    expect(g.trialRecord(vance, pr).notInEvidence.map((b) => b.id)).toContain("f_camera_log");
  });
  it("what a witness says on the stand is in evidence; what they said in an interview isn't", async () => {
    const { g, vance, pr } = await setup();
    g.recordStatement(vance, pr, "teo", "Teo says the guard grabbed Ruth's collar first.");
    g.recordStatement(vance, pr, "teo", "On the stand, Teo says the guard grabbed Ruth's collar first.", true);
    const { inEvidence, notInEvidence } = g.trialRecord(vance, pr);
    expect(inEvidence.filter((b) => b.kind === "statement")).toHaveLength(1);
    expect(notInEvidence.filter((b) => b.kind === "statement")).toHaveLength(1);
  });
  it("a damaging fact the People drew out on the stand is in evidence too", async () => {
    const { g, vance, pr } = await setup();
    g.harmInCourt(vance, pr, "ruth", "f_took");
    expect(g.trialRecord(vance, pr).inEvidence.map((b) => b.id)).toContain("f_took");
  });
  it("a fact conceded on cross goes on the record once, moving strength once (L4)", async () => {
    const { g, pr } = await setup();
    const before = pr.strengthShift;
    expect(g.onTheRecord(pr, "f_grab", false)).toBe(true);
    expect(g.onTheRecord(pr, "f_grab", false)).toBe(false);
    expect(pr.strengthShift).toBeLessThan(before);
    expect(pr.admitted).toEqual(["f_grab"]);
  });
});

describe("D40: exhibits on the stand", () => {
  it("the People's evidence is numbered, admitted defense records lettered; suppressed and excluded ones aren't in evidence", async () => {
    const g = await import("../src/engine/game");
    const vance = vanceJson as unknown as CaseFile;
    const career = g.newCareer("T", "local_kid");
    const pr = g.newProgress(vance, career);
    pr.foundFacts = ["f_briggs_prior", "f_camera_log"];
    pr.exhibitRulings = { f_camera_log: false }; // excluded in an older save
    g.fileWitnessList(vance, pr, [], ["f_camera_log", "f_briggs_prior"]);
    pr.suppressed.push(vance.evidence[0].id);
    const ex = g.exhibitsInEvidence(vance, pr);
    expect(ex.map((x) => x.id)).not.toContain(vance.evidence[0].id);
    expect(ex.map((x) => x.id)).not.toContain("f_camera_log");
    expect(ex.find((x) => x.id === vance.evidence[1].id)?.label).toBe("People's Exhibit 2");
    expect(ex.find((x) => x.id === "f_briggs_prior")?.label).toBe("Defense Exhibit A");
  });
});

describe("D44: you review what comes back and decide what to list", () => {
  const setup2 = async () => {
    const g = await import("../src/engine/game");
    const vance = vanceJson as unknown as CaseFile;
    const career = g.newCareer("T", "local_kid"); career.money = 5000;
    const pr = g.newProgress(vance, career);
    return { g, vance, career, pr };
  };
  it("records that hurt the client can be released, stay out unless listed, and hurt if listed (L4)", async () => {
    const { g, vance, career, pr } = await setup2();
    g.followLead(vance, pr, career, "incidents");
    expect(g.releaseRecords(vance, pr, career, "incidents", 4, () => 0.999).found.map((f) => f.id)).toEqual(["f_prior_warning"]);
    expect(g.exhibitCandidates(vance, pr).map((f) => f.id)).toContain("f_prior_warning");
    expect(g.trialRecord(vance, pr).inEvidence.map((b) => b.id)).not.toContain("f_prior_warning");
    const before = pr.strengthShift;
    expect(g.fileWitnessList(vance, pr, [], [])).toBeNull();          // not listed: the People never see it
    expect(pr.strengthShift).toBe(before);
    expect(g.fileWitnessList(vance, pr, [], ["f_prior_warning"])).toBeNull();
    expect(pr.strengthShift).toBeGreaterThan(before);                 // listed: it hurts
    expect(g.trialRecord(vance, pr).inEvidence.map((b) => b.id)).toContain("f_prior_warning");
  });
  it("a custodian's declaration that the footage doesn't exist is itself a record you can use", async () => {
    const { g, vance, career, pr } = await setup2();
    g.followLead(vance, pr, career, "footage");
    const r = g.releaseRecords(vance, pr, career, "footage", 4, () => 0.999);
    expect(r.found.map((f) => f.id)).toEqual(["f_no_footage"]);
    const before = pr.strengthShift;
    g.fileWitnessList(vance, pr, [], ["f_no_footage"]);
    expect(pr.strengthShift).toBeLessThan(before);
  });
});
