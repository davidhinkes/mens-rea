import type { Backstory, BackstoryId, Skill } from "./types";

/**
 * California law the game runs on (simplified for play; not legal advice). Agents and the
 * evaluator are checked against these. Ids are what motions and arguments cite.
 */
export interface Rule { id: string; title: string; text: string; }

export const LEGAL_CODE: Rule[] = [
  // Burden and procedure
  { id: "CALCRIM 220", title: "Reasonable doubt", text: "The People must prove each element of each charge beyond a reasonable doubt. The defendant is presumed innocent and need prove nothing." },
  { id: "PC 995", title: "Motion to dismiss the information", text: "A count must be dismissed if the evidence at the preliminary hearing does not give reasonable cause to believe the defendant committed it." },
  { id: "PC 1118.1", title: "Motion for acquittal", text: "After the People rest, the court must acquit on any count the evidence is insufficient to sustain." },
  { id: "PC 1001.95", title: "Misdemeanor diversion", text: "A judge may divert most misdemeanors; if the defendant completes the terms, the charge is dismissed with no conviction." },
  // Constitutional rules
  { id: "Miranda", title: "Miranda v. Arizona (1966); Missouri v. Seibert (2004)", text: "Statements from custodial interrogation are inadmissible in the People's case unless the suspect was first warned of the right to silence and to counsel and waived them. Questioning first and warning afterward (question-first) does not cure the violation." },
  { id: "4th Am / PC 1538.5", title: "Unlawful search and seizure", text: "Evidence from a search or seizure without a warrant, valid consent, probable cause or another exception is suppressed on a PC 1538.5 motion." },
  { id: "Brady", title: "Brady v. Maryland (1963); PC 1054.1", text: "The prosecution must disclose evidence favorable to the defense, including evidence that impeaches its witnesses." },
  { id: "Trombetta", title: "California v. Trombetta (1984); Arizona v. Youngblood (1988)", text: "When potentially useful evidence is lost or destroyed in bad faith, the court may impose sanctions, including instructing the jury it may infer the evidence would have favored the defense." },
  { id: "CALCRIM 222", title: "Evidence; what the attorneys say is not evidence", text: "The jury decides the case on the evidence: testimony, exhibits and stipulations. Nothing the attorneys say, in opening statements, closing arguments or questions, is evidence. In closing, counsel may argue what the evidence means and the reasonable inferences from it, but may not state facts that were never put in evidence." },
  { id: "PC 1326", title: "Subpoenas for records", text: "The court clerk issues a subpoena duces tecum for the defense; it is served on whoever holds the records. Records subpoenaed by the defense from someone who isn't a party go to the court, not to the defense, and the court decides whether the defense may receive them (it may first review them privately). The defense needs a plausible reason the records could help on a real issue in the case, not a fishing expedition." },
  { id: "PC 1054.3", title: "Reciprocal discovery", text: "The defense must disclose to the prosecution the names of the witnesses it intends to call at trial (other than the defendant), their relevant statements, and any real evidence it intends to offer, at least 30 days before trial (PC 1054.7)." },
  { id: "EC 1271 / 1561", title: "Business records", text: "A business's record of an act or event, made in the regular course of business at or near the time, is an exception to the hearsay rule (EC 1271). Records produced under a subpoena duces tecum with the custodian's sworn affidavit come in as if the custodian had testified (EC 1561, 1562)." },
  { id: "5th Am", title: "Right not to testify; Griffin v. California (1965)", text: "A defendant cannot be forced to testify, and the prosecution may not comment on the choice to stay silent. A defendant who does testify can be cross-examined like any witness." },
  // Evidence Code
  { id: "EC 1200", title: "Hearsay", text: "An out-of-court statement offered to prove the truth of what it says is inadmissible unless an exception applies." },
  { id: "EC 352", title: "Undue prejudice", text: "The court may exclude evidence whose probative value is substantially outweighed by the danger of undue prejudice, confusion or wasted time." },
  { id: "EC 1101", title: "Character evidence", text: "Evidence of a person's character or prior bad acts is inadmissible to prove they acted that way this time, but may be offered to prove motive, intent, plan or identity." },
  { id: "EC 1103", title: "Character of the alleged victim", text: "In a case involving force, the defendant may offer evidence of the alleged victim's violent character to show the victim was the aggressor." },
  { id: "EC 780", title: "Witness credibility", text: "The jury may consider anything bearing on a witness's truthfulness: bias, interest, motive, prior inconsistent statements, and ability to perceive." },
  { id: "EC 765 / 767", title: "Questioning witnesses", text: "Leading questions are generally barred on direct examination and allowed on cross. The court protects witnesses from harassment and undue embarrassment." },
  { id: "EC 1400", title: "Authentication", text: "A writing or recording must be shown to be what it claims to be before it is admitted; gaps in custody go to admissibility or weight." },
  // Substantive offenses and defenses
  { id: "PC 484/488", title: "Petty theft", text: "Taking property worth $950 or less with intent to permanently deprive the owner. A misdemeanor: up to 6 months in county jail." },
  { id: "PC 211", title: "Robbery", text: "Taking property from a person's presence against their will by force or fear. Force used to keep the property or escape counts (People v. Estes). Second degree: 2, 3 or 5 years in state prison, and a strike." },
  { id: "PC 490.5(f)", title: "Merchant's detention", text: "A merchant may detain a suspected shoplifter for a reasonable time using reasonable force. Unreasonable force by the merchant is not privileged." },
  { id: "CALCRIM 3470", title: "Self-defense", text: "A person may use reasonable force to defend against imminent unlawful force. The People must prove beyond a reasonable doubt the force was not justified." },
  { id: "PC 240/242", title: "Assault and battery", text: "Assault is an attempt to apply force with present ability; battery is willful, unlawful touching. Misdemeanors." },
  { id: "PC 245(a)(4)", title: "Assault by force likely to produce great bodily injury", text: "A wobbler: misdemeanor or felony up to 4 years." },
  { id: "PC 459/460", title: "Burglary", text: "Entering a structure with intent to commit theft or a felony inside. Residential burglary is first degree." },
  { id: "PC 459.5", title: "Shoplifting", text: "Entering an open commercial establishment to steal property worth $950 or less. A misdemeanor." },
  { id: "PC 532 / 487", title: "Theft by false pretenses; grand theft", text: "Obtaining property by knowingly false representations; over $950 is grand theft, a wobbler." },
  { id: "PC 550", title: "Insurance fraud", text: "Knowingly presenting a false or fraudulent insurance claim. Usually a felony." },
  { id: "VC 23152", title: "Driving under the influence", text: "Driving under the influence, or with 0.08% blood alcohol or more. A chemical test must be properly administered; breath machines require calibration and a 15-minute observation period (Title 17)." },
  { id: "HN 655", title: "Boating under the influence", text: "Operating a vessel under the influence or with 0.08% blood alcohol or more. Same testing rules as driving." },
];

export const ruleById = (id: string) => LEGAL_CODE.find((r) => r.id === id);

/**
 * The legal-code id a model meant. Exact ids pass through; a near miss ("PC 459" for
 * "PC 459/460", "PC 532/487" for "PC 532 / 487") resolves only when exactly one id fits.
 */
export function resolveRuleId(code: string): string | undefined {
  if (ruleById(code)) return code;
  const norm = (x: string) => x.replace(/\s+/g, "").toLowerCase();
  const c = norm(code);
  if (!c) return undefined;
  const fits = LEGAL_CODE.filter((r) => {
    const id = norm(r.id);
    if (id === c) return true;
    // "PC 459" fits "PC 459/460": the code is the id's first part, or one of its slash-separated parts
    const [law, ...nums] = r.id.split(" ");
    return nums.join("").split("/").some((n) => norm(`${law}${n}`) === c);
  });
  return fits.length === 1 ? fits[0].id : undefined;
}

/** How a character feels about the lawyer, from -3 to +3. */
export const ATTITUDES = ["hostile", "cold", "wary", "neutral", "open", "warm", "trusting"] as const;
export const attitudeWord = (a: number): string => ATTITUDES[Math.max(-3, Math.min(3, Math.round(a))) + 3];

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
    description: "Three years ago you were the best trial lawyer in the South Bay. Then the State Bar suspended you, and nobody says why to your face. You still know the code cold and you can still work a jury. Judges remember you, and not fondly.",
    skills: S(3, 3, 1, 1, 1, 2, 1, 3),
    money: 250,
    reputation: 1,
    perks: ["+1 Precedent and Rhetoric", "Judges are wary: motions are 1 harder"],
  },
  ex_cop: {
    id: "ex_cop",
    name: "The Ex-Cop",
    tagline: "Twelve years at LAPD Harbor Division, then night law school.",
    description: "You worked the port and Pacific Avenue before you crossed over. You know how a statement gets taken when the sergeant wants it fast, and which corners get cut. The dock crews remember the uniform.",
    skills: S(1, 1, 3, 1, 3, 2, 1, 2),
    money: 400,
    reputation: 0,
    perks: ["+2 on motions to suppress police evidence", "Dock workers start one step colder"],
  },
  local_kid: {
    id: "local_kid",
    name: "The Local Kid",
    tagline: "Grew up in San Pedro, three blocks from the fish market.",
    description: "Your father was a longshoreman until the automated cranes came. You got out, got a law degree at night, passed the bar on the second try, and came back. People here talk to you. Downtown lawyers barely do.",
    skills: S(0, 2, 1, 3, 1, 2, 3, 1),
    money: 150,
    reputation: 0,
    perks: ["Witnesses start one step warmer (two on the docks)", "Weak on citations: Precedent 0"],
  },
};

/**
 * Argument score (1..5) to roll modifier. The argument should matter more than the die:
 * the spread (-8..+7) is close to the d20's own range, so the die mostly decides close calls.
 */
/** Score → roll modifier (D37): falling short costs less than clearing the bar earns. A 1 can't win at all. */
export const SCORE_MOD: Record<number, number> = { 1: -8, 2: -3, 3: 0, 4: 4, 5: 7 };
/** An argument scored below this can't win a motion or a counteroffer, whatever the die says. */
export const MIN_WINNING_SCORE = 2;
export const MOTION_BASE_DC = 10;
export const MOTION_UNSUPPORTED_PENALTY = 8;
export const COURT_REVEAL_STRENGTH = 5;
export const MAX_DEFENSE_WITNESSES = 3;
export const MAX_EXHIBITS = 3;           // records the defense may list and offer (D39)
export const RELEASE_BAR = 1;            // releasing subpoenaed records (D45): any plausible reason. A bare request ~65%, a reasoned one 80%+, a baseless one never
export const RELEASE_TRIES = 2;          // the request with the subpoena, and one renewed request if denied (D45)
export const ADMIT_STRENGTH = 3;          // a helpful finding put before the jury in testimony
export const HARM_IN_COURT = 8;           // a damaging fact the People bring out on cross
export const IMPEACH_DC = 12;
export const MAX_OBJECTIONS = 2;          // the People object to at most this many claims per argument (L29)             // a defense witness holding up under cross (+ case difficulty)
