import type { Backstory, BackstoryId, Skill } from "./types";

/** Port Varrow Code: the invented legal code agents and the evaluator are checked against. */
export interface Rule { id: string; title: string; text: string; }

export const LEGAL_CODE: Rule[] = [
  { id: "PV-1", title: "Burden of proof", text: "The Crown must prove every element of a charge beyond reasonable doubt. The accused need prove nothing." },
  { id: "PV-2", title: "Hearsay", text: "A statement made out of court, offered to prove what it asserts, is excluded unless the speaker testifies or an exception applies." },
  { id: "PV-3", title: "Warning before questioning", text: "A person in custody must be told they may stay silent and may have counsel before police questioning. Answers given without that warning are inadmissible." },
  { id: "PV-4", title: "Unlawful search", text: "Evidence found in a search without a warrant or free consent is excluded, unless delay would have destroyed it." },
  { id: "PV-5", title: "Chain of custody", text: "Physical evidence must be accounted for from seizure to court. A broken or unexplained chain makes it inadmissible or reduces its weight." },
  { id: "PV-6", title: "Disclosure", text: "The Crown must give the defense all evidence that may help the accused, whether or not it intends to use it." },
  { id: "PV-7", title: "Lost or destroyed evidence", text: "Where the Crown or its witness lost or destroyed relevant evidence, the court may instruct the jury to assume it would have favored the accused." },
  { id: "PV-8", title: "Character and credibility", text: "The accused's past bad acts may not be used to show bad character. A witness's past acts of dishonesty or violence may be used to challenge their credibility." },
  { id: "PV-9", title: "Questioning witnesses", text: "Leading questions are barred on direct examination and allowed on cross-examination. Questions must be relevant and may not badger the witness." },
  { id: "PV-10", title: "Justified force", text: "Reasonable force used to escape or resist unlawful force is not a crime." },
  { id: "PV-12.1", title: "Petty theft", text: "Taking goods worth under 1,000 crowns without paying, intending to keep them. A misdemeanor." },
  { id: "PV-12.2", title: "Robbery in the second degree", text: "Theft accomplished by using or threatening force against a person. A felony. If the force was not used to take or keep the goods, the charge fails." },
  { id: "PV-14", title: "Assault", text: "Intentionally causing bodily harm to another, or threatening imminent harm. Aggravated if a weapon is used." },
  { id: "PV-16", title: "Fraud", text: "Gaining money or property by knowingly false statements that another relies on." },
  { id: "PV-18", title: "Burglary", text: "Entering a building without permission intending to commit a crime inside." },
  { id: "PV-20", title: "Impaired operation", text: "Operating a vehicle or vessel while impaired by drink or drugs. A breath or blood test must be taken within two hours and by certified equipment." },
];

export const ruleById = (id: string) => LEGAL_CODE.find((r) => r.id === id);

export const SKILL_INFO: Record<Skill, { name: string; color: string; blurb: string }> = {
  precedent: { name: "Precedent", color: "#c9a25a", blurb: "Recalls the code and what's admissible" },
  rhetoric: { name: "Rhetoric", color: "#d9775b", blurb: "Phrasing, persuasion, the closing line" },
  suspicion: { name: "Suspicion", color: "#8fa8c8", blurb: "Notices lies and gaps in a story" },
  empathy: { name: "Empathy", color: "#c98bb0", blurb: "Reads what a witness is afraid of" },
  composure: { name: "Composure", color: "#9fb39a", blurb: "Keeps you steady under pressure" },
  memory: { name: "Memory", color: "#b9a6e0", blurb: "Catches contradictions with earlier words" },
  conscience: { name: "Conscience", color: "#e6d7a8", blurb: "Objects when you cut corners" },
  ambition: { name: "Ambition", color: "#e0614f", blurb: "Wants the win, whatever it costs" },
};

const S = (p: number, r: number, su: number, e: number, co: number, m: number, cn: number, a: number): Record<Skill, number> =>
  ({ precedent: p, rhetoric: r, suspicion: su, empathy: e, composure: co, memory: m, conscience: cn, ambition: a });

export const BACKSTORIES: Record<BackstoryId, Backstory> = {
  fallen_star: {
    id: "fallen_star",
    name: "The Fallen Star",
    tagline: "You used to win the cases that made the papers.",
    description: "Three years ago you were the best trial lawyer in Port Varrow. Then came the suspension, and nobody says why to your face. You still know the code cold and you can still work a jury. Judges remember you, and not fondly.",
    skills: S(3, 3, 1, 1, 1, 2, 1, 3),
    money: 250,
    reputation: 1,
    perks: ["+1 Precedent and Rhetoric", "Judges are wary: motions are 1 harder"],
  },
  ex_cop: {
    id: "ex_cop",
    name: "The Ex-Cop",
    tagline: "Twelve years on the force, then night school.",
    description: "You walked a beat on the docks before you crossed over. You know how a statement gets taken when the sergeant wants it fast, and which corners get cut. The dock crews remember the uniform.",
    skills: S(1, 1, 3, 1, 3, 2, 1, 2),
    money: 400,
    reputation: 0,
    perks: ["+2 on motions to suppress police evidence", "Dock workers start one step colder"],
  },
  local_kid: {
    id: "local_kid",
    name: "The Local Kid",
    tagline: "Grew up three streets from the fish market.",
    description: "Your father worked the cranes until the cranes stopped needing him. You got out, got a law degree from a correspondence school, and came back. People here talk to you. The bar association barely does.",
    skills: S(0, 2, 1, 3, 1, 2, 3, 1),
    money: 150,
    reputation: 0,
    perks: ["Witnesses start one step warmer (two on the docks)", "Weak on citations: Precedent 0"],
  },
};

/** Argument score (1..5) to modifier. */
export const SCORE_MOD: Record<number, number> = { 1: -3, 2: -1, 3: 0, 4: 2, 5: 4 };
export const MOTION_BASE_DC = 10;
export const MOTION_UNSUPPORTED_PENALTY = 8;
export const COURT_REVEAL_STRENGTH = 5;
export const CROSS_QUESTIONS = 4;
