# Mens Rea — design snapshot

The living design doc is in Notion ("Mens Rea — Legal CRPG Design Notes"). This file is a
condensed snapshot of what the code implements. Requirement and decision ids (R#, D#)
match Notion.

## Requirements

| ID | Requirement |
| --- | --- |
| R1 | Phone-first website, also works on a laptop |
| R2 | Input is text; voice comes from the phone keyboard's dictation |
| R3 | AI agents play every character; conversations are open-ended |
| R4 | Engine owns facts, dice and outcomes; AI owns words and argument scores |
| R5 | Cases are AI-generated, complete and locked before play |
| R6 | State is persistent; case files, documents and transcripts never change once written |
| R7 | The player's own Claude account pays for now; a hosted version must stay possible |
| R8 | Classic Western CRPG look and feel |
| R9 | Cheap by default: most calls on the cheapest model |
| R10 | Full lifecycle: intake, discovery, motions, plea, trial, verdict |

## Key decisions

- D12 First build: one short case through all six phases (~20 minutes).
- D13 Tone: grounded, a little grim, occasionally funny, real moral choices.
- D14 Portraits: stylized duotone portraits drawn in code.
- D15 Input: free typing; buttons only when a simple answer is expected.
- D17 Audience: adults.
- D18 Difficulty: fair but tough; a lesser charge or lighter sentence for a guilty client is a win.
- D19 Protagonist: enter a name, pick a backstory; backstories change odds.
- D20 Law: real California law, simplified (Penal Code, Evidence Code, CALCRIM, key cases).
  Setting: San Pedro and the Port of Los Angeles, LA County Superior Court, LAPD Harbor
  Division, the LA County DA ("the People"). Money in dollars.
- D26 Commentary (replaces D21's coach): no hints before arguing; after each ruling or
  verdict, commentary on what worked and what hurt, and the specific law that governed.
- D29 The People examine their own witnesses first. Before the defense crosses, the
  prosecutor's direct examination plays out as a transcript (from the DA's file only; the
  witness's guarded topics stay out) and goes to Documents. The witness answers cross
  consistently with it.
- D30 Defense witnesses. Before the opening the player files a witness list (up to 3, only
  people they've interviewed, plus the client; PC 1054.3 means the People see it). In the
  defense case the player examines each one with open questions; leading questions draw a
  sustained objection (EC 767) and cost the question. Then the People cross: the engine
  decides what comes out (every damaging fact the witness knows) and rolls whether the attack
  on the witness's `weakness` lands (EC 780). The AI only narrates that. The client may
  testify (5th Am): the jury hears their story, and the People can bring out what they
  admitted to you.
- D31 One roll per motion. Filing runs as a single hearing: the People respond (bluffs they
  catch are shown inline), the bar, your argument and the number needed are shown, and the
  judge rules on one d20 without a separate Roll button.

## Case lifecycle

1. **Intake** — pick a client from the board, interview them (they may lie).
2. **Discovery** (D22) — the DA's packet (police report, evidence list, prosecution
   witnesses) is the only fixed list. Everything else is open-ended: the player types what
   they want done; an investigator agent maps it onto the case's hidden leads and people
   (never seeing the facts behind them); the engine applies costs and decides findings.
   Witnesses can put new testimony on the record (`record_statement`), which goes on the
   board as attributed statements: citable evidence, not ground truth.
3. **Pretrial motions** (D23, D27) — up to 3, written freely. Two judgments are set
   against each other: the **legal bar** (1-5, how demanding the law is for this remedy on
   these facts, regardless of how it's argued; set by a clerk agent, anchored to the case file
   for the case's real openings, +1 if nothing in the notes supports it) and **your argument**
   (1-5, the evaluator's score of what you actually wrote, after any bluffs are called out).
   Target on d20 + Precedent (+ backstory bonuses) = 11 + 3 x (bar - argument), plus
   credibility penalties. Both judgments and the number you need are shown before the roll.
   An argument of 1 can't win. Real openings carry the case file's effects (suppress, reduce
   charge, ...); anything else can win at most a small edge.
4. **Plea bargaining** — the offer follows case strength; one counter-argument can improve
   it a tier; the client decides with your advice.
5. **Trial** — witness list (D30), opening (sets jury mood), the People's case (their
   direct, then your cross: facts revealed in court lower strength; D29), the defense case
   (your direct, then the People's cross; D30), closing (counts double).
6. **Verdict** — d20 + closing modifier + jury mood vs 4 + strength ÷ 5.

## Scoring (first drafts)

- Case strength 0–100 = sum of active evidence weights. Suppressed items count 0; each
  finding that undercuts an item halves it (max twice).
- Argument score 1–5 → modifier −8, −5, 0, +4, +7; a 1 (nonsense) can never win a motion or
  counteroffer, even on a natural 20. The argument matters more than the die.
- Scoring judges reasoning, not legal vocabulary: plain English counts fully; citing statutes
  is a bonus, never required (D24). "Case notes" (formerly "the board") = prosecution evidence,
  findings and witness statements; claims are checked against them. Trial arguments lower the
  People's strength by (score − 3) × 3 (a weak one raises it); the closing counts double.
- Defense testimony: a helpful finding the jury hears from your witness −3 (−5 if first
  revealed on the stand); each damaging fact the People bring out +8; a witness who cracks
  on cross (d20 + trust + preparation, −2 under subpoena, vs 12 + case difficulty) gives back
  half of what they gave (at least 3) and costs 1 jury mood.
- Checks: d20 + skill (0–5) + modifiers ≥ difficulty.
- Verdict: ≥ DC + 5 full acquittal; ≥ DC acquittal on the main charge (lesser charge
  if the case has one); DC − 1 or − 2 hung jury; lower is guilty as charged.

## Bluffing (D25)

Arguments are scored as made: claims beyond the case notes aren't penalized by the scorer.
Instead the scorer lists them, and the prosecution tries to call each one out: a claim that
contradicts the record is caught automatically; an unsupported one is caught on a check
(d20 + 2 + case difficulty vs 10 + Composure). Each catch costs 1 point of argument score
(never below 2 by itself) and 1 credibility; each credibility point lost adds 2 to later
motion difficulties and drags the verdict roll. Bluffs that slip past stand. Witnesses can
be bluffed in interviews; they have no proof unless shown and decide in character.

Openings are never objected to (no evidence is in yet; an opening previews it). Claims in
the opening that go beyond the notes become promises. At closing, a quick check asks which
promises the evidence now backs; for each unkept one the prosecution may throw it back in
its closing (same check as a bluff), costing a point of jury mood. Closings and cross
questions can draw real objections ("arguing facts not in evidence", "assumes facts not
in evidence").

## Harness

The game is its own agent harness. Each call is rebuilt from engine state: role rules,
world and legal code, character card, unlocked facts, scene, recent transcript, the
player's line. Character agents get tools (`reveal_fact`, `adjust_attitude`,
`offer_choices`); the engine validates every call. The evaluator returns JSON scored
against a fixed rubric and never sees the hidden truth.
