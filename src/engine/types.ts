// Core data model. A CaseFile is written once (by hand or by the generator),
// validated, then locked. CaseProgress is the mutable play state for one case.

export type Skill =
  | "precedent" | "rhetoric" | "suspicion" | "empathy"
  | "composure" | "memory" | "conscience" | "ambition";

export const SKILLS: Skill[] = [
  "precedent", "rhetoric", "suspicion", "empathy",
  "composure", "memory", "conscience", "ambition",
];

export type Phase = "intake" | "discovery" | "motions" | "plea" | "trial" | "verdict" | "closed";
export const PHASES: Phase[] = ["intake", "discovery", "motions", "plea", "trial", "verdict"];

/** How a fact can be unlocked. Any one satisfied condition unlocks it. No conditions = freely told. */
export interface Unlock {
  attitude?: number;                       // character attitude toward the lawyer >= n
  check?: { skill: Skill; dc: number };    // player passes a skill check (rolled once per conversation)
  shown?: string[];                        // player has shown one of these evidence or fact ids
}

export interface Fact {
  id: string;
  topic: string;                // non-spoiling hint, e.g. "what happened at the door"
  text: string;                 // what the player learns, written as a case-board note
  knownBy: string[];            // character ids who can reveal it; "lead:<id>" for leads
  unlock?: Unlock;
  undercuts?: string[];         // evidence ids this fact weakens
  helpsDefense: boolean;        // false = damaging to the client (e.g. a confession to you)
}

export interface Evidence {
  id: string;
  name: string;
  description: string;          // as it appears in the prosecution file
  weight: number;               // 5..25 contribution to case strength
}

export interface Character {
  id: string;
  name: string;
  role: string;                 // "client", "stock clerk", "arresting officer", ...
  side: "client" | "neutral" | "prosecution";
  age?: number;
  personality: string;
  voice: string;                // how they talk
  wants: string;                // what they want from the conversation
  hides: string;                // what they are reluctant to say and why (no hidden-truth spoilers)
  startAttitude: number;        // -3..3
  dockSide?: boolean;           // dock community member (affects some backstories)
  portraitSeed: number;
  testifies?: boolean;          // prosecution witness at trial
  interviewCost?: number;       // unused since D42 (discovery has no time limit)
  hidden?: boolean;             // not in the DA's packet: the player must find them
  findHint?: string;            // what kind of request would turn them up
  weakness?: string;            // what the prosecution attacks if the defense calls them (never shown before)
}

export interface Lead {
  id: string;
  label: string;                // "Subpoena the camera maintenance log"
  blocks: number;
  money: number;
  reveals: string[];            // fact ids (knownBy should include "lead:<id>")
  check?: { skill: Skill; dc: number };
  failText?: string;
  hint?: string;                // what kind of free-text request finds this lead (never shown)
  subpoena?: boolean;           // records subpoenaed from someone outside the case: they go sealed to the court first (D43)
}

export type MotionEffect =
  | { kind: "suppress"; evidenceId: string }
  | { kind: "strength"; amount: number }           // negative lowers strength
  | { kind: "reduce_charge" }                      // drop to the lesser charge
  | { kind: "jury"; amount: number };

export interface MotionDef {
  id: string;
  name: string;                 // "Motion to suppress the station-house statement"
  summary: string;              // one line on what it asks
  rule: string;                 // legal code rule id, e.g. "Miranda"
  difficulty: number;           // 0..8 added to base 10
  supportedBy: string[];        // fact ids; with none found, difficulty +8
  effects: MotionEffect[];
}

export interface PleaTier {
  minStrength: number;          // offer applies when strength >= this
  terms: string;                // "Plead to petty theft; 90 days, suspended"
  rating: 0 | 1 | 2 | 3;        // 0 harsh .. 3 excellent (for reputation/fee)
}

export interface Charge { code: string; name: string; }

export interface CaseFile {
  id: string;
  title: string;                // "The People v. Ruth Vance"
  type: string;                 // shoplifting, assault, ...
  blurb: string;                // one-line story for the client board
  setting: string;              // where and when, a short paragraph
  clientId: string;
  charge: Charge;
  lesserCharge?: Charge;
  truth: string;                // hidden: what really happened (engine + generator only)
  characters: Character[];
  evidence: Evidence[];
  facts: Fact[];
  leads: Lead[];
  motions: MotionDef[];
  pleaTiers: PleaTier[];        // sorted by minStrength descending
  outcomes: {
    acquittal: string;
    lesser: string;
    hung: string;
    guilty: string;
  };
  prosecutor: { name: string; style: string; portraitSeed: number };
  judge: { name: string; temperament: string; portraitSeed: number };
  fee: { appointed: boolean; retainer: number; bonusFull: number; bonusPartial: number };
  blocks: number;               // discovery time blocks; unused since D42
  difficulty: 1 | 2 | 3;
}

export type Speaker =
  | { kind: "player" }
  | { kind: "character"; id: string }
  | { kind: "voice"; skill: Skill }
  | { kind: "system" }
  | { kind: "dice" }
  | { kind: "counsel" };          // the prosecutor examining a witness

export interface Line {
  speaker: Speaker;
  text: string;
  at: number;
}

export interface DiceResult {
  label: string;
  roll: number;
  mods: { label: string; value: number }[];
  total: number;
  dc: number;
  success: boolean;
  note?: string;                // why a roll can't succeed, shown with it (L21)
}

export interface LegalDoc {
  id: string;
  kind: "file" | "motion" | "ruling" | "offer" | "verdict" | "note" | "records";
  title: string;
  body: string;
  at: number;
}

export interface Conversation {
  id: string;                   // "<characterId>:<n>"
  characterId: string;
  context: "intake" | "interview" | "cross" | "direct"; // cross: a People's witness; direct: a defense witness
  lines: Line[];
  questionsLeft?: number;       // only in saves from before D35: examinations have no limit now
  summary?: string;             // the character's memory of this talk, for later visits (D32)
  filedLines?: number;          // lines already written to Documents
}

export interface CaseProgress {
  caseId: string;
  phase: Phase;
  blocksLeft: number;
  foundFacts: string[];
  suppressed: string[];
  chargeReduced: boolean;
  attitudes: Record<string, number>;
  checkedFacts: Record<string, boolean>;      // fact ids whose unlock check was already rolled
  shown: Record<string, string[]>;            // characterId -> ids shown to them
  leadsDone: string[];
  motionsFiled: string[];
  strengthShift: number;                      // trial argument shifts
  juryMood: number;                           // -2..2
  closingMod: number;
  offerTier?: number;                         // index into pleaTiers currently offered
  offerImproved?: boolean;
  pleaCountered?: boolean;
  conversations: Conversation[];
  docs: LegalDoc[];
  log: DiceResult[];
  trialStep?: "list" | "opening" | "cross" | "defense" | "closing" | "deliberation" | "done";
  defenseWitnesses?: string[];                // filed witness list (disclosed to the People)
  testimony?: Record<string, Testimony>;      // defense witnesses who took the stand
  admitted?: string[];                        // defense facts the jury heard: testimony on the stand or admitted exhibits
  exhibits?: string[];                        // fact ids on the filed exhibit list (PC 1054.3(a)(2), D39)
  exhibitRulings?: Record<string, boolean>;   // fact id -> admitted?
  crossDone: string[];
  contacts?: string[];                        // hidden characters the player has found
  statements?: Statement[];                   // testimony recorded during interviews
  credibility?: number;                       // 0 = clean; each bluff the prosecution catches costs 1
  closingReview?: Review;                     // evaluator commentary on the closing, shown after the verdict
  promiseResults?: ClaimCheck[];
  openingPromises?: { claim: string; contradicts: boolean }[]; // opening claims the evidence must later back up
  investigations?: Investigation[];
  sealed?: string[];            // lead ids whose subpoenaed records wait at the court for release (D43)
  releaseTries?: Record<string, number>; // lead id -> requests to release made (D45)
  result?: { outcome: "plea" | "acquittal" | "lesser" | "hung" | "guilty"; text: string; fee: number; rep: number };
}

/** The evaluator's verdict on one argument (D24, D26). */
export interface Score {
  score: number; legal_basis: number; evidence_cited: string[]; relevance: number; persuasion: number;
  unsupported_claims: string[]; note: string;
  /** Factual claims not backed by the case notes. Not penalized here: the prosecution may call them. */
  claims_outside_record: OutsideClaim[];
  /** Teaching feedback (the game doubles as a lesson in argument). */
  strengths: string[]; weaknesses: string[];
  /** After-the-fact legal commentary: the specific code sections and cases that governed. */
  law_notes: string;
}

/** A factual claim the lawyer made that the case notes don't back (D25). */
export interface OutsideClaim {
  claim: string;
  contradicts: boolean;         // flatly contradicts the record
  why?: string;                 // what the record lacks or says instead, naming the note (L29)
}

/** A claim beyond the record and whether the prosecution caught it (D25). */
export interface ClaimCheck extends OutsideClaim { caught: boolean; challenged?: boolean; }

/** What an argument changed, as the engine applied it. The UI shows this; it never recomputes it. */
export interface Effect {
  strength: number;             // change to the People's case strength (positive hurts the defense)
  jury: number;                 // change to jury mood
  roll: number;                 // modifier this argument adds to its roll
}

/** A scored argument as shown in commentary: after bluff checks, with what it did. */
export type Review = Score & { challenges?: ClaimCheck[]; original?: number; effect?: Effect; effectNote?: string };

/** How a defense witness did on the stand. */
export interface Testimony {
  directScore?: number;
  shift: number;                // net change to the prosecution's case from this witness
  harmful: string[];            // damaging fact ids that came out on the People's cross
  impeached?: boolean;          // the People's attack on their credibility landed
  dice?: DiceResult;
  done: boolean;
}

/** Something a character said on the record. It is testimony, not ground truth. */
export interface Statement { id: string; by: string; text: string; at: number; court?: boolean; } // court: said on the stand, so in evidence

export interface Investigation {
  ask: string;                  // what the player asked to do
  narration: string;            // how it went (no facts: findings come from the engine)
  outcome: "lead" | "person" | "none" | "refused";
  findings: string[];           // fact ids found
  contact?: string;             // character id uncovered
  sealed?: string;              // lead id: records subpoenaed, now sealed at the court (D43)
  blocks: number;
  money: number;
  at: number;
}

export type BackstoryId = "fallen_star" | "ex_cop" | "local_kid";

export interface Backstory {
  id: BackstoryId;
  name: string;
  tagline: string;
  description: string;
  skills: Record<Skill, number>;
  money: number;
  reputation: number;
  perks: string[];              // shown to the player
}

export interface Career {
  name: string;
  backstory: BackstoryId;
  skills: Record<Skill, number>;
  reputation: number;           // -5..10
  money: number;
  activeCaseId?: string;
  board: string[];              // case ids waiting on the board
  closed: { caseId: string; title: string; outcome: string; fee: number }[];
  createdAt: number;
}
