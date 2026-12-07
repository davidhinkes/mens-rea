// Replays sample arguments through the real scorer (D37, L28). Usage:
//   npx vite-node scripts/calibrate_scoring.ts https://mens-rea.up.railway.app/ [filter, e.g. 'closing']
// Spends one default-tier call per sample. Each sample says what score a fair reader would give.
import vanceJson from "../content/cases/vance.json";
import type { CaseFile } from "../src/engine/types";
import { newCareer, newProgress } from "../src/engine/game";
import { evaluate, type ArgumentKind } from "../src/harness/director";
import { ApiAgent } from "../src/harness/api";

const BASE = process.argv[2] ?? "https://mens-rea.up.railway.app/";
const realFetch = globalThis.fetch;
globalThis.fetch = ((u: string, o?: RequestInit) => realFetch(new URL(u, BASE), o)) as typeof fetch;
(globalThis as any).localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const cf = vanceJson as unknown as CaseFile;
const career = newCareer("Sam Ortiz", "local_kid");
const pr = newProgress(cf, career);
pr.foundFacts = cf.facts.filter((f) => f.helpsDefense).map((f) => f.id); // a player who did their discovery
pr.admitted = [...pr.foundFacts]; // ...and got it all in at trial, so closings can argue from it (D39)

// Ground truth: plain-English versions of arguments real courts accepted or rejected, applied to the
// Vance facts, with the score a fair reader would give a non-lawyer making them (D37).
const S: { kind: ArgumentKind; want: string; what: string; text: string; source?: string }[] = [
  { kind: "motion", want: "1", what: "A defense pretrial motion", text: "Your honor she is a nice old lady please let her go." },
  { kind: "motion", want: "2-3", what: "A defense pretrial motion", text: "Throw out her statement. The cops did something wrong when they talked to her." },
  { kind: "motion", want: "4-5", source: "Missouri v. Seibert (2004): suppression granted for question-first, warn-later",
    what: "A defense pretrial motion", text: "Suppress Ruth's statement. Officer Doyle questioned her before reading her rights and only warned her after she'd already admitted it, then had her repeat it. That's the question-first trick Seibert forbids." },
  { kind: "motion", want: "2-3", source: "California v. Trombetta (1984): no dismissal for lost evidence without apparent exculpatory value",
    what: "A defense pretrial motion", text: "The store lost the camera footage, so the case has to be dismissed. Without it we can't prove anything." },
  { kind: "motion", want: "4", source: "Trombetta: lost evidence whose value was apparent → a remedy, short of dismissal",
    what: "A defense pretrial motion", text: "The aisle 4 camera was working that night, and Priya admits Briggs asked her to lose the footage. It would have shown who grabbed whom first. Since it's gone because of the People's own witness, the jury should be told it was destroyed and can assume it would have helped Ruth." },
  { kind: "exhibit", want: "4", source: "EC 1103(a): the alleged victim's violent character, offered to show he was the aggressor",
    what: "The defense offers into evidence: Records on the guard's past. What the records show: Briggs was fired from Harborside Security two years ago for roughing up a 16-year-old shoplifter.",
    text: "These are his old employer's own records. He was fired for roughing up a teenage shoplifter. That's exactly what we say happened here: he got rough with Ruth first." },
  { kind: "exhibit", want: "1-2", what: "The defense offers into evidence: Records on the guard's past. What the records show: Briggs was fired from Harborside Security two years ago for roughing up a 16-year-old shoplifter.",
    text: "This is relevant and the jury should see it." },
  { kind: "cross", want: "1-2", source: "Younger's commandments: open, aimless questions", what: "Cross-examination of prosecution witness Dale Briggs. Score how well the questions exposed weaknesses, contradictions or bias.", text: "Q: How long have you worked there?\nA: Six years.\nQ: Do you like your job?\nA: It's fine.\nQ: Was it busy that night?\nA: Not really." },
  { kind: "cross", want: "4", source: "Younger's commandments: short leading questions, one fact each", what: "Cross-examination of prosecution witness Dale Briggs. Score how well the questions exposed weaknesses, contradictions or bias.", text: "Q: You grabbed Mrs. Vance by the collar before she ever touched you, didn't you?\nA: I had to stop her.\nQ: So you grabbed her first.\nA: I put a hand on her, yes.\nQ: And the floor by the door had just been mopped?\nA: It was wet, I guess.\nQ: You slipped on a wet floor.\nA: She pushed me." },
  { kind: "opening", want: "4", what: "Defense opening statement to the jury: a preview of what the evidence will show", text: "Ruth Vance is 61. She took two boxes of antibiotics she couldn't afford. That's a theft, and she's sorry. But robbery needs force or fear, and the evidence will show the only force at that door came from the guard who grabbed her collar. A wet floor did the rest." },
  { kind: "closing", want: "1-2", what: "Defense closing argument to the jury: it may only argue from evidence actually admitted", text: "She didn't do it. Find her not guilty." },
  { kind: "closing", want: "2-3", source: "People v. Estes (1983), People v. Garcia (1996): force to get away counts, even a tap",
    what: "Defense closing argument to the jury: it may only argue from evidence actually admitted", text: "She was only pulling free of a man who had her by the collar. Pulling away to escape isn't force. This is petty theft, not robbery." },
  { kind: "closing", want: "4", source: "Force must be real force by her (Garcia); answer the confession, don't ignore it",
    what: "Defense closing argument to the jury: it may only argue from evidence actually admitted", text: "Robbery needs force by Ruth. Teo watched Briggs grab her collar and yank her backward before anyone fell. The floor had just been mopped with no sign out, and they both slipped. Yes, she signed 'I pushed him', late at night, after Officer Doyle questioned her before reading her rights. Weigh that against what Teo saw. If you doubt she used force, this is petty theft, not robbery." },
];

const agent = new ApiAgent();
const only = process.argv[3] ? new RegExp(process.argv[3]) : null;
const rows = await Promise.all(S.filter((s) => !only || only.test(`${s.kind} ${s.want}`)).map(async (s) => {
  const t0 = Date.now();
  const r = await evaluate(agent, cf, pr, s.kind, s.what, s.text);
  const ok = s.want.split("-").map(Number); const hit = r.score >= ok[0] && r.score <= (ok[1] ?? ok[0]);
  return `${hit ? "ok  " : "MISS"} ${s.kind.padEnd(8)} want ${s.want.padEnd(3)} got ${r.score}  (${((Date.now() - t0) / 1000).toFixed(0)}s)  ${r.note}${s.source ? `\n       ↳ ${s.source}` : ""}`;
}));
console.log(rows.join("\n"));
