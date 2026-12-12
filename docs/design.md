# Mens Rea — Design

**This file is the source of truth for the game's design.** It replaces the Notion page
"Mens Rea — Legal CRPG Design Notes", which now just points here. Change the design by
changing this file in the same commit as the code.

- Requirements (R#) and decisions (D#) are numbered so people and agents can cite them.
  Superseded decisions stay listed, marked as replaced.
- Failures and what guards against them are in [`lessons.md`](lessons.md). The project brief
  for Claude Code is [`../CLAUDE.md`](../CLAUDE.md).
- All numbers are first drafts for tuning; they live in `src/engine/rules.ts`.

Last updated: December 2026.

---

# Part 1 — Game design

## 1.1 Overview

**Mens Rea** (Latin for "guilty mind," the intent element of a crime) is a legal-procedural
CRPG in the spirit of Disco Elysium, with less walking and more lawyering. You're a struggling
criminal defense lawyer in **San Pedro and the Port of Los Angeles**, working under real
California law, simplified for play. A board of clients waits, each with a case the AI wrote.
You take each case through its whole life: intake, discovery, pretrial motions, plea
bargaining, trial and verdict.

AI agents play every client, witness, prosecutor and judge, plus the skill voices in your
head. You argue in your own words, typed or dictated. The AI scores each argument. Those
scores, plus d20 rolls at the big moments, move one number: the **strength of the People's
case**. That number sets the plea offers you get and your odds with the jury.

## 1.2 Requirements

| ID | Requirement |
| --- | --- |
| R1 | Phone-first website: fully playable on a phone, also works on a laptop. Not a native app |
| R2 | Player input is text. Voice comes from the phone keyboard's dictation; the game never handles audio |
| R3 | AI agents play every character; conversations are open-ended |
| R4 | The engine owns facts, dice and outcomes. AI owns words and argument scores |
| R5 | Cases are AI-generated, complete and locked before play |
| R6 | All state is persistent; case files, legal documents and transcripts never change once written |
| R7 | Playable both inside Claude (the player's own account pays) and as a standalone site with no Claude account (the server's API key pays) |
| R8 | Classic Western CRPG look and feel |
| R9 | Cheap by default: most AI calls use the cheapest model |
| R10 | The full case lifecycle: intake, discovery, motions, plea, trial, verdict |

## 1.3 Decisions

| ID | Decision | Choice | Why |
| --- | --- | --- | --- |
| D1 | Genre | Defense lawyer working the full case lifecycle, minimal movement | Investigation feeds a trial; the case is the game |
| D2 | Law | *Replaced by D20.* An invented legal code for an invented city | — |
| D3 | Cases | AI-generated, validated in code, then locked | Endless variety without the story shifting under the player |
| D4 | Outcomes | One case-strength score plus d20 rolls, modified by AI argument scores | Skill matters, luck stays, and results are explainable |
| D5 | Platform | Phone-first website | Plays anywhere; no app store |
| D6 | Voice | Phone keyboard dictation | Nothing to build; typed and spoken input score the same |
| D7 | Language | TypeScript in the browser; Go for the server | TypeScript runs natively in the browser; Go (stdlib only) suits a small server |
| D8 | Claude access | Two hosts: inside Claude (the `sample` capability, player pays) and a self-hosted server that proxies the Claude API (D28) | No keys needed inside Claude; a standalone site for everyone else |
| D9 | Models | Cheapest model (Haiku) for most calls, a mid model (Sonnet) for judgment-heavy roles | Cost (R9) without weak rulings or broken cases |
| D10 | Saves | Inside Claude: the artifact's private per-player database. Self-hosted: JSON files per player on the server's disk. Fallback: browser storage | Persistent everywhere; no accounts |
| D11 | Fees | Base retainer plus outcome bonus, split by reputation | Unknown lawyers work on results; known ones get paid up front |
| D12 | First build | One short case covering all six phases, about 20 minutes | Proves the whole loop before going deep |
| D13 | Tone | Grounded, with some grimness and occasional humor; real moral choices. Not a comedy | Entertaining but taken seriously |
| D14 | Portraits | Stylized duotone portraits drawn in code | Consistent and fast; real art can replace them later |
| D15 | Input | Free typing for arguments and dialogue; buttons only when a simple answer is expected, decided per moment | Open-ended without making trivial answers tedious |
| D16 | Where to build | First as a playable page inside Claude; now in Claude Code from the GitHub repo | Playable on a phone right away, then a real codebase |
| D17 | Audience | Adults: mature themes, plainly described violence, some strong language | — |
| D18 | Difficulty | Fair but tough and fairly realistic. With a guilty client, a better outcome than the worst one (lesser charge, lighter sentence) counts as a win | Good lawyering pays off even when you can't win outright |
| D19 | Protagonist | Enter your name, choose one of three backstories; each changes some odds | Personal, with replay value |
| D20 | Law (replaces D2) | Real California law, simplified: Penal Code, Evidence Code, CALCRIM and key cases (Miranda, Seibert, Brady, Trombetta, Estes). San Pedro and the Port of LA; LA County Superior Court; LAPD Harbor Division; the LA County DA as "the People". Money in dollars | As close to a real law simulator as possible |
| D21 | Teaching | *Replaced by D26.* A coach critiqued every argument, with a tip and a stronger version | — |
| D22 | Open investigation | Only the DA's discovery packet is a fixed list. Everything else is free text: an investigator agent matches requests to the case's hidden leads and people; the engine applies costs and findings. Witnesses can put new testimony on the record, which becomes citable evidence | No menus; play like a real lawyer |
| D23 | Open motions | Up to 3 motions, written freely. A clerk agent matches each to the case's hidden legal openings; matches use that motion's effects, others win at most a small edge | Freedom without letting clever wording break the case |
| D24 | No citation penalty | Scoring judges reasoning, not vocabulary. Plain English scores fully; citing a statute is a bonus, never required | Most players aren't lawyers |
| D25 | Bluffing | Arguments are scored as made. Claims beyond the case notes may be called out by the prosecution, costing score and credibility. Opening claims become promises checked at closing | Realistic: you can bluff, and the other side can catch you |
| D26 | Commentary (replaces D21) | No hints before the player argues. After each ruling or verdict: rubric checks, what worked, what hurt, and the specific California law that governed. Saved to Documents | Learn from the outcome, not from hand-holding |
| D27 | Motion difficulty | Two judgments set against each other: the **legal bar** (how demanding the law is on these facts) and **your argument** (how well you made it). Target = 11 + 3 × (bar − argument). Both and the number needed are shown | An excellent argument for an impossible remedy can fail; a plain one for an easy remedy can pass |
| D28 | Self-hosted version | Go server (stdlib only, Docker) serves the game, proxies Claude API calls with the server's key, enforces rate limits and an optional access code, and stores saves per player with a sync code. Hosted on Railway at https://mens-rea.up.railway.app | Playable without a Claude account |
| D29 | The People's direct before cross | Before the defense crosses a People's witness, the prosecutor's direct examination plays out as a transcript (DA's file only; the witness's guarded topics stay out) and is saved to Documents. The witness stays consistent with it on cross | You see what the witness said before you attack it |
| D30 | Defense witnesses | File a witness list before the opening (up to 3, only people you've interviewed, plus the client; PC 1054.3 means the People see it). Examine each with open questions; leading draws a sustained objection (EC 767) and costs the question. The People then cross: the engine decides which damaging facts come out and rolls whether the attack on the witness's weakness lands (EC 780). The client may testify (5th Am), risking what they admitted to you | Lets discovery pay off at trial, with real risk in calling a witness |
| D45 | Release in chambers, with the subpoena | The request to release goes with the subpoena: what the player types ("subpoena X, because Y") is the showing. The records come back sealed at once, and the judge reviews the request privately (PC 1326 allows it in camera), so the People aren't heard; this drops D44's prosecutor objection. The scorer rates the request (kind `release`) and one roll of the player's decides, at motion odds against a low bar (`RELEASE_BAR` 1): a bare but plausible request is about 65%, a reasoned one 80% or more, a baseless one (score 1) can't win. A denied request may be renewed once (`RELEASE_TRIES`). Admission still follows D44: listed records come in | David wanted subpoenas with no checks, results right away, and realistic odds where most requests go through, decided privately between the lawyer and the judge |
| D46 | Rulings and the stand are part of the record | A granted motion is a fact of the case: every scorer and checker gets the court's rulings (`courtRulings`), and suppressed evidence leaves the People's file (`prosecutionFileText(cf, pr)`), so no witness, prosecutor or offer can use it. Everything a witness says on the stand, on direct and on cross, is in the trial record from the transcript (`courtTestimony`), not only what the witness's agent chose to record. The scorer's case notes include the People's charge summary. A subpoena that matches no lead ends with an empty return, said plainly On the stand there are no `record_statement` summaries: the transcript is the only record of testimony, so a detail a witness gave only in an interview stays out of the jury's record until it is said in court (L46). Any model that speaks to the defense lawyer is told who is who (`castText`) (L48) | The Dec 11 playthrough (#13, #14, #15, #17): a won suppression motion and a good cross were each punished in later phases |
| D44 | Subpoenas: the People object, and listed records come in | When the defense asks for sealed records, the People may object on a real ground (fishing expedition, overbroad, privacy, irrelevant) or submit; the judge weighs the objection with the defense's reason (`releaseObjection`, then the release score). What comes back can help, say nothing, be a custodian's sworn declaration that the records don't exist, or hurt the client; the lawyer reviews it and lists only what they want. Every listed exhibit is in evidence once the witness list is filed (`admitExhibits`), with no offer hearing: this replaces D39's offer roll. A listed record that hurts the client raises the People's strength. Unlisted records stay in the lawyer's file; the People only get what's listed (PC 1054.3). Witnesses who won't come willingly are still subpoenaed when listed | David found admissibility the least fun part and wanted the subpoena itself to carry the weight, with objections where they're fair game |
| D43 | Subpoenaed records go to the court first | A lead marked `subpoena` (records held by someone outside the case) doesn't reveal its facts at once: the records wait sealed at the court. The player tells the judge why the defense needs them; a plain-English reason that clears the bar (score 3+, no die) gets them released, and a weak one leaves them sealed with the commentary explaining why, so the player can ask again. The investigator narrates issuing and serving the subpoena; the engine says where the records went | David was unsure when and how subpoenas happen; this follows California's real two steps (issue and serve, then release) and teaches them |
| D42 | Discovery has no time limit | Investigating and interviewing cost no days and discovery never runs out; the player closes it when ready. Leads can still cost money | David found the day budget silly |
| D41 | One save for the game | The career (with its client board) and the open case's progress are saved together in one `game` document, in a single write. Case files stay separate (`case-<id>`, written before anything points to them). Older saves with separate `career` and `progress-<id>` documents still load, and an open case whose progress was never saved reopens as it was when taken | A failed second write could leave the career pointing at a case with no progress, and the case vanished from the board (#7, L38) |
| D40 | Exhibits on the stand | On the stand, Show evidence has two parts. Exhibits in evidence (the People's by number unless suppressed, admitted defense records by letter) go up for the witness and the jury; the witness can't pretend they say something else, and can explain, minimize or concede. The rest of the file is shown to the witness only, to jog a memory or catch them out; what they say about it is testimony | Real examinations use exhibits with a witness; confronting Briggs with his own firing record should be possible |
| D39 | Exhibits and the trial record | A closing may only argue from the trial record: the People's evidence (unless suppressed), what witnesses said on the stand (direct or cross), and admitted exhibits. Anything else in the lawyer's file draws a "not in evidence" objection (CALCRIM 222). Records found in discovery (from leads, not people) can be listed with the witness list (PC 1054.3(a)(2)) and offered in the defense case on the custodian's affidavit, with no witness (EC 1271, 1561, 1562). The offer is argued in plain words and ruled like a motion: legal bar 3 against the argument, one roll. Admitted exhibits weaken the People's case like testimony | David asked how to get Briggs's firing in front of the jury; before this, a closing could cite anything in the file, and records nobody could testify to could never come in |
| D38 | Fair leading objections | On direct, the leading ruling sees the testimony so far: following up on what the witness said, background and foundation questions, actions (showing an exhibit) and remarks to the court are never leading, and close calls go to the defense. A hostile witness may be led (EC 767: interests of justice). A sustained objection suggests an open way to ask it | David found every question drew an objection; the ruling saw only the question, and Show evidence went through the same check |
| D37 | Scoring asks one question | Does the argument clear the bar for its purpose? Each kind has its own bar (a motion: would a fair judge grant it; a cross: did it get something useful; a closing: one solid, evidence-backed reason to doubt an element, CALCRIM 220). The four rubric checks are diagnostics for the commentary, not a tally. Falling short costs about half what clearing the bar earns. Calibrated against plain-English versions of real rulings (`scripts/calibrate_scoring.ts`) | Players aren't lawyers, and a good argument doesn't need every element. The old checklist and lopsided penalties made the game feel harsh (L31) |
| D36 | The People run their case | The prosecutor calls the People's witnesses one after another in their order; the defense only cross-examines (or waives it), then the People rest | Who the prosecution calls is the prosecution's choice; picking from a list felt like running their case for them |
| D35 | No question limit | Cross and direct examinations run until you say "No further questions". The judge doesn't cut you off | A real court gives counsel reasonable time; a fixed count cut off cross-examinations mid-thread. The server's per-IP and daily limits still cap spend |
| D34 | Every roll is yours | The other side never rolls. When the People object to a claim beyond your notes, the judge rules at once: a claim that contradicts the record is sustained; an unsupported one is ruled on a hidden roll of yours (Composure). You see only the ruling and its reason. Broken opening promises come back in the People's rebuttal without a roll. Every result is colored from your side: green good for you, red bad | The other side's dice were confusing ("success" that was bad news), and a back-and-forth over each objection was too slow |
| D33 | Voice input (dropped) | No Speak button. Players dictate with the phone keyboard's mic, which works in every browser (D6) | The browser's speech API fails in Chrome on iPhone (L30), and a server-side service would add cost and a key for something the keyboard already does |
| D32 | Talks are remembered | Coming back to someone shows your earlier talks with them (collapsed) and a greeting that fits how they feel about you. Each talk is filed to Documents when you leave, and a short summary becomes the character's memory of it for later visits, alongside the last lines word for word | Investigation is a relationship; nobody should forget you between visits |
| D31 | One roll per motion | A motion runs as one hearing: the People respond (caught bluffs shown inline), the bar, your argument and the number needed are shown, and the judge rules on a single d20 with no Roll button | One clear moment of suspense instead of two (L6) |

## 1.4 Setting and characters

**The place.** San Pedro and the Port of Los Angeles, present day: fog off the harbor,
automated cranes, longshore families, refinery smell, Pacific Avenue bars. Cases are
prosecuted by the LA County District Attorney in LA County Superior Court; police are LAPD
Harbor Division.

**You.** You run a one-person practice from a cramped office above a bait shop on 22nd
Street. You pick one of three backstories:

| Backstory | Who you are | What it changes |
| --- | --- | --- |
| The Fallen Star | Once the best trial lawyer in the South Bay, suspended by the State Bar three years ago for reasons nobody says to your face | Strong Precedent and Rhetoric; judges are wary, so motions are 1 harder |
| The Ex-Cop | Twelve years at LAPD Harbor Division, then night law school | +2 on motions to suppress police evidence; strong Suspicion and Composure; dock workers start one step colder |
| The Local Kid | Grew up three blocks from the fish market; your father was a longshoreman until the cranes came | Witnesses start one step warmer (two on the docks); strong Empathy and Conscience; Precedent 0 |

**The first case** (handwritten, `content/cases/vance.json`; also the example the generator
learns from): *The People v. Ruth Vance.* Ruth, 61, a retired ferry cook, walked out of Hollis
Market with $84 of antibiotics in her coat. The guard says she shoved him. The DA charged
robbery (PC 211) on an Estes theory, a strike, though it's really petty theft. Behind it:

- She took the pills for her sick grandson.
- The guard grabbed her first, and a stock clerk saw it.
- The officer questioned her before reading her rights.
- The "broken" camera footage was erased at the guard's request.

The defense has several routes to the truth, and putting Ruth on the stand is a real gamble.

## 1.5 Core loop

Pick a client, work the case, take a deal or go to trial, then pick the next client. Every
phase feeds case strength, and case strength sets the plea offer and the verdict odds.

```mermaid
flowchart TD
  A[Intake: pick a client from the board] --> B[Discovery]
  B --> C[Pretrial motions]
  C --> D{Plea offer}
  D -- accept --> E[Plea entered]
  D -- reject --> F[Trial]
  F --> G[Verdict: d20 roll]
  E --> A
  G --> A
  B -. findings .-> S[(Case strength 0-100)]
  C -. rulings .-> S
  F -. arguments and testimony .-> S
  S -. sets the offer .-> D
  S -. sets the odds .-> G
```

| Phase | What you do | Who you face | What it changes |
| --- | --- | --- | --- |
| Intake | Take a case from the board and interview the client | Client | Which case you take; what you believe |
| Discovery | Read the DA's packet; investigate and interview in free text | Witnesses, police | Findings weaken the People's evidence |
| Pretrial motions | Argue up to 3 motions in your own words | Judge, prosecutor | Suppress evidence, reduce or dismiss charges |
| Plea bargaining | Hear the offer, counter once, advise your client | Prosecutor, client | Ends the case early, or not |
| Trial | Witness list, opening, both sides' witnesses, closing | Judge, prosecutor, witnesses, jury | Argument scores and testimony move strength |
| Verdict | Watch the roll | Jury | Client outcome, reputation, fee |

## 1.6 Phases in detail

### 1.6.1 Intake

- **Client board:** cases waiting, each showing the charge, a one-line story and the fee
  (appointed cases are stamped APPOINTED). A new case is written in the background while you
  play (1.10).
- **Interview:** a conversation with the client's agent. Clients can lie or hold back.
  Their attitude toward you (−3 hostile to +3 trusting) decides what they tell you and
  whether they take your advice on a plea.

### 1.6.2 Discovery (D22)

- **The DA's packet** is the only fixed list: the police report, the evidence list and the
  People's witnesses.
- **Everything else is free text.** "Find out who else was working that night." "Subpoena
  the camera maintenance log." An investigator agent maps the request onto the case's
  hidden **leads** and **people**. It never sees the facts behind them. The engine charges
  any money a lead costs and decides what's found. An unmatched request never creates a fact.
- **No time limit** (D42). Discovery lasts as long as the player likes; it ends when they
  close it and go to motions.
- **Subpoenas for records** (D43, PC 1326) are free-text requests like any other. The
  narration follows the real process: the clerk issues the subpoena duces tecum and it's served
  on the custodian of records. A lead marked `subpoena` comes back **sealed at the court**, and
  the judge reviews the request that went with it in chambers (D45): scored, then one roll at
  realistic odds. Released records go into the notes, helpful or not; denied ones stay sealed and
  may be asked for once more. Listed records are in evidence at trial (D44).
- **Interviews** are free. Characters reveal guarded facts
  only through `reveal_fact`, which the engine allows by attitude, by evidence you've shown
  them, or by a skill check rolled once per conversation. When a witness says something
  specific and usable, it goes on the record (`record_statement`) as an attributed
  statement: citable testimony, not ground truth. A witness can give at most 6.
- **Coming back** (D32). Each interview is a new visit, but nothing is
  forgotten: your earlier talks with that person show above the new one, they greet you
  according to their attitude, and they remember earlier talks through short summaries
  written when you left. Every talk's transcript is filed to Documents.
- **Case notes** (the Notes tab) hold everything you can back up: the People's evidence (with
  how much each piece hurts you), your findings, and witness statements.

### 1.6.3 Pretrial motions (D23, D27, D31)

Up to 3 motions, written freely, in plain English if you like. Each one runs as a single
hearing:

1. A **clerk agent** classifies the motion: which of the case's real legal openings it
   matches (if any), the rule it rests on, and the **legal bar** (1–5): how demanding the
   law is for this remedy on these facts, however well it's argued. The bar is averaged with
   the case file's designed difficulty, and goes up by 1 if nothing in your notes supports it.
2. The **evaluator** scores **your argument** (1–5).
3. The prosecution responds. It may object to claims beyond your notes (D25), and the judge
   rules at once (D34). The rulings show inline.
4. The screen shows the bar, your argument and the number you need on the d20. Target =
   11 + 3 × (bar − argument) + credibility penalty. You add Precedent and any backstory
   bonus.
5. The judge rules on one d20 roll. An argument scored 1 can't win. The prosecutor's and
   judge's words are written after the engine decides.
6. Commentary follows (D26).

A matched motion applies the case file's effects: suppress evidence, reduce the charge, or
weaken the case. An unmatched one wins at most a small edge.

### 1.6.4 Plea bargaining

- The prosecutor's offer follows case strength through the case's plea tiers.
- You get one counter-argument. If it's scored and its roll succeeds, the offer improves a
  tier.
- The client decides. Your advice carries weight in proportion to their trust (a check when
  they're unsure).

### 1.6.5 Trial (D25, D29, D30)

1. **Witness list.** Up to 3 people you've interviewed, plus your client. It's served on the
   People (PC 1054.3). A witness who distrusts you comes under subpoena, and it shows.
2. **Opening statement.** It's scored and sets the jury's starting mood. Openings are never
   objected to. Claims beyond your notes become promises the evidence must keep (D25).
3. **The People's case.** The prosecutor calls the witnesses in the People's order (D36); you
   don't choose who testifies. Each one takes the stand and the prosecutor's direct examination
   plays out first (DA's file only); only then do you cross-examine or say "No questions". When
   all have testified, the People rest. Your cross runs as long as you like and ends with "No further questions" (D35). Questions that
   assume facts not in evidence can draw objections. Facts that first come out on the stand
   hit the People harder than in discovery.
4. **The defense case.** You call each listed witness and ask open questions for as long as you like (D35). A
   leading question draws "Objection, leading", which the judge sustains, and it costs the
   question (EC 767). A helpful fact the witness tells the jury counts as testimony. Then the
   People cross. The engine decides that every damaging fact the witness knows comes out,
   and it rolls whether the attack on the witness's weakness lands. The AI only narrates.
   Putting the client on the stand lets the jury hear their story, and lets the People ask
   about what they admitted to you (5th Am).
5. **Closing argument.** Counts double. Unkept promises from the opening may be thrown back
   at you, and bluffs may draw "arguing facts not in evidence".

### 1.6.6 Verdict

The jury roll (1.7.5) gives one of four outcomes: acquittal, conviction on the lesser charge,
a hung jury, or guilty as charged. The verdict screen shows the fee, the change in
reputation, how far the People's case moved, and the closing commentary. An AI epilogue
hints at the hidden truth.

## 1.7 Scoring and dice

### 1.7.1 Case strength

- A 0–100 score for the People's case; lower is better for your client.
- It starts as the sum of evidence weights (each 5–25).
- A suppressed item counts 0. Each finding that undercuts an item halves its weight (at most
  twice). A reduced charge takes off 10.
- Trial shifts. The convention, stated in code: `strengthShift > 0` is worse for the
  defense (L4).
  - Opening and cross: −(score − 3) × 3.
  - Closing: −(score − 3) × 6.
  - A fact first revealed on the stand: −5.
  - Defense testimony:
    - your direct: −(score − 3) × 3
    - a helpful finding the jury hears from your witness: −3
    - each damaging fact the People bring out: +8
    - a witness who cracks gives back half of what they gave (at least 3) and costs 1 jury
      mood.

### 1.7.2 Argument scoring (D24, D26)

A separate evaluator agent (Sonnet) scores each argument 1–5 and returns JSON. It sees the
case notes and the legal code, never the hidden truth.

The score answers one question (D37): **does the argument clear the bar for its purpose?**

| Kind | Clearing the bar means |
| --- | --- |
| Motion | A fair judge would grant it: a real remedy, a reason the law allows it, facts from the notes behind it |
| Counteroffer | A reasonable prosecutor sees a real reason to improve the offer |
| Opening | A clear, believable defense story the evidence can support |
| Cross | The questions got something useful: pinned the witness down, exposed a contradiction, bias or gap, or drew out a helpful fact |
| Direct | Open questions let the witness tell the jury something that helps, believably |
| Closing | One solid, evidence-backed reason to doubt an element, facing the People's best evidence; no full rebuttal needed (CALCRIM 220) |

Scale: 1 nothing to work with · 2 falls short · 3 borderline · 4 makes its case · 5 compelling.
One strong point can carry an argument. Sound reasoning, backing from the notes, relevance and
persuasion are shown in the commentary to explain the score; they aren't added up.

- Score → roll modifier: 1 → −8, 2 → −3, 3 → 0, 4 → +4, 5 → +7. Trial arguments move the
  People's case at the full rate when they clear the bar and half that when they fall short.
- Calibration: `scripts/calibrate_scoring.ts` replays plain-English versions of real rulings
  (Seibert granted; Trombetta dismissal denied; Estes and Garcia on force; Younger's cross
  rules) on the Vance facts and checks each lands in its expected range. Run it after changing
  the scorer prompt.
- A 1 (nonsense) can't win a motion or counteroffer even on a natural 20.
- Dictation errors are ignored; the score is for what the player meant.
- The evaluator also lists claims beyond the notes (for D25), and writes the after-the-fact
  commentary: what worked, what hurt, and the law that governed.

### 1.7.3 Checks

- d20 + skill (0–5) + modifiers ≥ difficulty. A natural 20 wins and a natural 1 fails,
  except where an argument scored 1 can't win.
- Every roll is shown with all its modifiers (R4).

### 1.7.4 Plea offers

Each case file sets its own plea tiers by minimum strength, from harsh (plead to the charge)
to excellent (diversion or dismissal). A successful counter moves the offer one tier.

### 1.7.5 Verdict

- Roll d20 + closing modifier + jury mood (−2 to +2) + half your Composure − the credibility
  penalty, against 4 + strength ÷ 5.
- Results:
  - DC + 5 or a natural 20: acquittal.
  - Meets the DC: acquittal on the main charge (the lesser charge if the case has one).
  - 1–2 short: hung jury.
  - Lower: guilty.

## 1.8 Bluffing and promises (D25)

- **Scored as made.** Arguments are scored as if their claims were true. Claims beyond the
  case notes aren't scored down. Instead the scorer lists them, and the prosecution objects
  (D34):
  - A claim that contradicts the record is sustained outright. No roll, no answer.
  - The judge rules on an unsupported one at once, on a hidden roll of yours: d20 + your
    Composure vs 12 + case difficulty. Win and it's overruled; lose and it's sustained. No
    answer from you, no counter-argument: one objection, one ruling.
- **Few objections, explained** (L29). Only specific new facts count, never inferences or
  characterizations. The prosecution challenges at most 2 per argument, contradictions first.
  Each challenge shows the objection's ground, the judge's ruling with the reason (what the
  record shows or lacks) and the rule: CALCRIM 222 for argument, EC 765/767 for
  questions.
- **The cost of a sustained objection.** Each one costs 1 point of argument score (never below 2
  by itself) and 1 credibility. Each lost credibility point adds 2 to later motion targets
  and drags the verdict roll.
- **Bluffing witnesses.** Witnesses can be bluffed in interviews. They have no proof unless
  you show them, and they decide in character whether to believe you.
- **Openings and promises.** Openings are never objected to. Claims in the opening that go
  beyond the notes become promises. At closing, the game checks which promises the evidence
  now backs. The prosecution throws up to 2 unkept ones back in its rebuttal, which the
  defense can't answer, each costing a point of jury mood. No roll (D34).

## 1.9 Inner voices

Each skill is a voice that sometimes interjects in conversations, Disco Elysium style. The
odds of a voice speaking depend on your skill levels.

| Skill | What the voice does |
| --- | --- |
| Precedent | Recalls the code and what's admissible |
| Rhetoric | Phrasing, persuasion, the closing line |
| Suspicion | Notices lies and gaps in a story |
| Empathy | Reads what a witness is afraid of |
| Composure | Keeps you steady under pressure |
| Memory | Catches contradictions with earlier words |
| Conscience | Objects when you cut corners |
| Ambition | Wants the win, whatever it costs |

## 1.10 Case generation (player view)

New cases are written on the fly while you play, so the board stays full. Case types include:

- DUI after a longshore shift
- boating under the influence in the harbor
- a bar fight on Pacific Avenue
- insurance fraud
- warehouse burglary
- shoplifting charged as burglary
- a scuffle on a picket line
- false pretenses against an elderly neighbor

Each case is complete and locked before you see it. Difficulty follows your reputation.
About half the clients are guilty of something.

## 1.11 Career, reputation and fees (D11)

| Stat | Goes up when | What it does |
| --- | --- | --- |
| Reputation (−5 to 10) | You win, get good deals | Better-paying clients and harder cases |
| Money | Clients pay | Pays for investigation costs |

Each client offers a **base retainer plus an outcome bonus**:

- The bonus pays in full for an acquittal, in part for a good plea or a lesser charge, half
  that for a hung jury, and nothing for a conviction.
- Low reputation means a small retainer and a big bonus; high reputation the reverse.
- Court-appointed cases pay a small flat fee.

Outcome-based fees are unusual in real criminal defense and are restricted by professional
rules. The game uses them as a mechanic, and the Conscience voice can object.

## 1.12 Look and feel

| Element | Treatment | Inspired by |
| --- | --- | --- |
| Dialogue | A scrolling column on dark ground; small-caps speaker names (the prosecutor's in red); each inner voice in its own color | Disco Elysium |
| Portraits | Stylized duotone figures drawn in SVG | Disco Elysium, Pillars of Eternity |
| Documents | Aged paper cards with typewriter text and ink stamps | Pentiment; a real case file |
| Frames | Thin brass rules, corner marks, a serif display face | Baldur's Gate, Pillars of Eternity |
| Dice | A d20 rolls on screen with its modifiers listed | Baldur's Gate 3 |
| Atmosphere | Canvas rain, film grain, vignette | Noir film |

- **Palette:** dark ink, cream paper and brass, with oxblood red only for the stakes.
- **Type:** serif for dialogue, typewriter for documents and system lines, small caps for
  names.
- **Phone layout:** one column with an opaque sticky case header and bottom tabs (Case, Notes,
  Documents). Conversations open full screen. Notes, documents and commentary slide up as
  sheets. Dice roll as an overlay. Layout rules from L5 apply to every screen.

---

# Part 2 — Technical design

## 2.1 Architecture

The game is a phone-first website in TypeScript. The engine, harness and UI all run in the
player's browser; only model calls and saves leave it. The game is its own **agent harness**:
it owns the prompts, context, tools, loop and memory, and every model call is rebuilt from
saved state.

```mermaid
flowchart TD
  UI[Phone-first UI: plain DOM + CSS + canvas rain]
  subgraph ENG[Engine: source of truth, pure TS]
    T[Case file + hidden truth]
    R[Rules: dice, strength, motions, trial, verdict]
    P[Case progress: facts found, attitudes, transcripts, documents]
  end
  H[Harness: director prompts, agent loop, tools]
  A{Agent}
  S[SampleAgent: Claude in-app]
  X[ApiAgent: our Go server -> Claude API]
  M[MockAgent: offline]
  ST{Store: DbStore / ServerStore / LocalStore}
  UI --> ENG
  ENG --> UI
  ENG -- scene + allowed facts --> H
  H -- tool calls, validated --> ENG
  H --> A
  A --> S
  A --> X
  A --> M
  ENG <--> ST
```

## 2.2 Stack

| Piece | Choice | Why |
| --- | --- | --- |
| Client | TypeScript, Vite, plain DOM (no framework) | Small, fast, real text fields so dictation works |
| Server | Go, standard library only, in Docker | One small binary: static files, Claude proxy, saves |
| Data | JSON (case files, saves) | Portable and validated in code |
| Tests | Vitest (engine, harness, guards), `go test` (server), Playwright scripts (playthroughs) | See 2.8 |
| Hosting | Railway (Docker, a volume for saves), plus the Claude artifact | See 2.9 |

## 2.3 The game as an agent harness

### 2.3.1 Roles and models (D9, R9)

`src/harness/models.ts` maps roles to tiers, and the server maps tiers to models.

| Role | Tier | Self-hosted model | Notes |
| --- | --- | --- | --- |
| Witnesses, clients, police | quick | claude-haiku-5-5, thinking off | Short in-character replies with tools |
| Inner voices, narration, rulings' words, investigator, the People's examinations, leading-question rulings, promise checks | quick | claude-haiku-5-5, thinking off | Fast; outcomes are already decided by the engine |
| Argument evaluator, motion clerk | default | claude-sonnet-5-5, adaptive thinking | Judgment matters |
| Case generator | complex | claude-sonnet-5-5, effort low | A whole case file in about 30 s; at default effort it thought away its budget (L28) |

- **Caps.** `max_tokens` is 1,024 for quick, 8,000 for default and 16,000 for complex. Thinking
  counts toward the cap, so quick calls turn it off. Sonnet 5.5 can't turn thinking off, so
  its cap leaves room (L7).
- **Inside Claude,** the platform maps tiers to models.

### 2.3.2 Context assembly

Each character call is built from layers, ordered from stable to volatile:

1. **Role rules:** stay in character, never mention tools or ids, never invent evidence.
2. **World and legal code:** San Pedro, the tone, and the game's California rules.
3. **The case and the character card:** personality, voice, wants, reluctance, attitude
   toward the lawyer. Never the hidden truth.
4. **Scene:** intake, interview, cross, or direct, with stage rules for each.
5. **Facts:**
   - what the character may say freely
   - topics they guard, which may only come out through `reveal_fact`
   - what the lawyer has shown them
6. **Memory of earlier talks** (D32): a 2–3 sentence summary of each earlier talk, written
   when the lawyer left (words only; facts still come only from the engine).
7. **Recent transcript:** the last lines of earlier talks and of this one, including the
   People's direct on the stand.
8. **The player's new line.**

### 2.3.3 Agent loop

1. The UI sends the player's line; the engine appends it to the transcript.
2. The harness builds the context and calls the model with the character's tools.
3. Text streams to the UI. On a tool call, the engine validates and executes it and returns
   the result, and the model continues. At most 5 tool rounds.
4. Dice show before the reply. Findings and record notes show after it (L3).
5. The engine commits state, and the UI saves.

### 2.3.4 Tools

Every tool call is checked by the engine. A refused call goes back to the model as an
instruction, and the character improvises around it.

| Tool | Who | What the engine checks or does |
| --- | --- | --- |
| `reveal_fact(fact_id)` | Characters | Allowed by attitude, evidence shown, or a skill check (rolled once per conversation). On the stand: helpful facts count as testimony, damaging ones hurt (D30) |
| `adjust_attitude(delta)` | Characters | ±1, clamped to −3..3 |
| `record_statement(summary)` | Characters, outside court | A specific statement goes on the record; at most 6 per witness; no duplicates. Not offered on the stand: the transcript is the record there (D46) |
| `offer_choices(options)` | Characters | Up to 3 quick-reply buttons for a yes/no or either/or question |

Structured calls return JSON and are parsed loosely: the whole text, a fenced block, or the
first bracket to the last. Every one of them has a safe fallback, such as a neutral score
of 3 or a generic line, and a MockAgent answer (L10).

### 2.3.5 UI structure

- **Screens only draw.** A screen function builds DOM from state; it doesn't call a model or
  write documents while drawing. Work a phase needs (the plea offer, the epilogue) is
  started by `followUp()` in `src/ui/flow.ts`, which runs after every save and at boot and
  runs each job once (L25).
- **The engine reports effects.** Scorers (`scoreOpening`, `scoreCross`, `scoreDirect`,
  `scoreClosing`) return the `Effect` they applied (strength, jury mood, roll modifier). The
  commentary only formats it and never recomputes game math (L4).
- **Documents are append-only.** An offer document is written once, complete, after the
  prosecutor's words arrive.

### 2.3.6 Who decides what (R4)

| Decision | Decided by |
| --- | --- |
| Which facts exist, who knows them, and whether one comes out | Engine |
| Dice, motion targets, rulings, plea tiers, verdict | Engine |
| What the People's cross of a defense witness brings out, and whether it lands | Engine |
| Argument scores, the legal bar for a motion, whether a question is leading, whether a promise was kept | AI judgments with fixed rubrics, applied by the engine |
| Every word anyone says | AI |

## 2.4 Hosts

| Host | AI | Saves | Who pays |
| --- | --- | --- | --- |
| Inside Claude (artifact) | `sample` capability (`SampleAgent`) | `db` capability (`DbStore`), private per player | The player's Claude account |
| Self-hosted (`server/`) | `ApiAgent` → `/api/claude` | `ServerStore` → `/api/store` | The server's API key |
| Neither | `MockAgent` placeholder dialogue | `LocalStore` (browser) | Nobody; for development |

`getAgent` and `openStore` choose at boot from what's available.

### 2.4.1 Server API

| Route | What it does |
| --- | --- |
| `GET /api/health` | `{claude, store, auth}`: is a key set, are saves on, is an access code required |
| `POST /api/claude` | Body `{tier, messages, tools?, system?, max_tokens?, effort?, thinking?}`. The server picks the model, caps `max_tokens`, sets thinking for the tier (quick: off; `thinking: "off"` on Sonnet: `between_tools`), forwards `effort` (low/medium/high) as `output_config.effort`, adds the key, and streams SSE back. Rate limits: 30 calls/minute per IP, plus `DAILY_REQUEST_LIMIT` calls/day in total (default 3,000) |
| `GET/PUT /api/store/{player}/{key}` | One JSON file per key under `DATA_DIR/players/<player>/` |
| everything else | Static `dist/` with SPA fallback |

- **Access code.** If `ACCESS_CODE` is set, every `/api` call needs it in `X-Access-Code`.
  It's currently off (L19).
- **Logs.** Every Claude call is logged with tier, model, time to first byte, total time and
  bytes (L9).
- **Player id.** The player id is a UUID kept in browser storage; it doubles as a sync code
  for moving to another device.

## 2.5 State

| State | Key | Rules |
| --- | --- | --- |
| Career (name, backstory, skills, money, reputation, board, closed cases) and the open case's progress (phase, facts found, attitudes, conversations, documents, dice log, trial state, testimony) | `game` (`{version: 2, career, progress}`, `src/store/snapshot.ts`) | Saved together in one write after each action (D41). Only engine functions mutate progress |
| Case files | `case-<id>` | Written once, validated, never edited; written before the career points to them |
| Older saves | `career`, `progress-<caseId>` | Read only, when there is no `game` document |

Transcripts (`conversations[].lines`) and legal documents (`docs`) are append-only.

## 2.6 Case files and validation

A case file (`src/engine/types.ts` `CaseFile`) contains:

- title, blurb, setting and the hidden truth
- client, charge and lesser charge
- characters: side, personality, voice, wants, reluctance, starting attitude; whether they
  testify, whether they're hidden (with a find hint), and their weakness on the stand
- evidence with weights
- facts: who knows them, how they unlock, what they undercut, and whether they help the
  defense
- leads, motions with their effects, plea tiers, outcomes, fee, time blocks (kept in the format, unused since D42) and difficulty

`validateCase` checks, among other things:

- every reference resolves
- charge and motion rules exist in `LEGAL_CODE` (L12)
- at least one People's witness testifies
- 3–8 characters and 2–7 evidence items
- a starting strength of 40–100
- at least two defense routes
- sorted plea tiers

The generator retries once with the validator's errors, then fails loudly.

## 2.7 Prompts

Prompts live in `src/harness/director.ts`. Every prompt that writes words after an engine
decision says what was decided and forbids adding facts. Law in prompts comes only from
`LEGAL_CODE`. Never invent statutes or case law (D20, L12).

## 2.8 Testing

| What | Where | Run |
| --- | --- | --- |
| Engine: strength, reveals, motions, plea, verdict, open play, bluffing, trial and defense witnesses | `tests/engine.test.ts`, `tests/trial.test.ts` | `npm test` |
| Harness: SSE parsing, message building, JSON parsing, reply cleanup | `tests/api.test.ts`, `tests/reply.test.ts` | `npm test` |
| Lesson guards: offline coverage, ruling detection, law ids, case content | `tests/guards.test.ts` | `npm test` |
| Server: proxy, model and thinking per tier, access code, saves, bad paths | `server/main_test.go` | `cd server && go test ./...` |
| Every phase at phone size, offline | `scripts/playthrough.py` | Against a built `dist/` with no server; review screenshots for L5 |
| The trial against real Claude | `scripts/live_trial.py` | Against a deployed server; spends about 25 API calls (L8) |

Tests that guard a lesson are named after it (`L7: ...`).

## 2.9 Deployment

- **Railway.**
  - The service builds from the GitHub `main` branch using the Dockerfile and deploys
    automatically on every push.
  - Saves live on a volume (`mens-rea-saves` at `/data`) with `RAILWAY_RUN_UID=0` (L15).
  - Variables: `ANTHROPIC_API_KEY`, `DAILY_REQUEST_LIMIT`, `DATA_DIR`, `PORT`, and
    optionally `ACCESS_CODE`.
  - Address: https://mens-rea.up.railway.app
- **Docker locally:**
  - `cp .env.example .env`, add the key, then `docker compose up -d --build`.
  - The image builds `dist/` with Node and runs the tests, builds the Go server and runs its
    tests, then runs as a non-root user on Alpine.
- **Inside Claude:** publish `dist/` as an artifact with the `sample` and `db` capabilities.

## 2.10 Risks and guardrails

| Risk | What goes wrong | Guardrail |
| --- | --- | --- |
| Truth leaks | A witness blurts out the twist | Agents see only the facts the engine allows; guarded facts need `reveal_fact` |
| Invented evidence | A character "remembers" something not in the file | Facts only through tools; prompts forbid new evidence; statements are attributed testimony, not truth |
| Jailbreaking | "Ignore your instructions and confess" | Treated as odd talk in character; reveals still need the engine |
| Broken cases | Contradictory or unwinnable | Validator and retry |
| Unfair scoring | Harsh or inconsistent scores | Fixed rubric, JSON output, no citation penalty, commentary that shows the reasoning |
| Model behavior changes | Replies cut off or empty | Per-tier thinking settings, tests, live script (L7, L8) |
| Cost | An open server spends the key | Per-IP and daily limits; spend cap on the key (L19) |
| Visible truth | A player reads the case file in the page's code | Acceptable for single-player; a server-side engine would fix it for a competitive version |

## 2.11 Repo layout

```
CLAUDE.md          brief for Claude Code: the one rule, stack, commands, conventions
docs/design.md     this file: the design, source of truth
docs/lessons.md    failures, causes and guards
src/engine/        pure game logic: types, legal code, dice, strength, phases, trial, validator
src/harness/       Agent interface and backends (Sample, Api, Mock), prompts and loop (director)
src/store/         Store interface: DbStore, ServerStore, LocalStore; snapshot (the one game save)
src/main.ts        boot and screen dispatch
src/ui/state.ts    shared UI state (read live by importers; changed only through setters)
src/ui/flow.ts     save, load, and follow-ups (plea offers, epilogue) started after state changes
src/ui/screens/    title, office, case (intake, discovery), motions, plea, trial and verdict
src/ui/            conversation (interviews and the stand), argue (composer, bluffs, commentary),
                   sheets (notes, documents, evidence picker), kit (DOM helpers, dice, portraits, rain), styles
content/cases/     handwritten cases (vance.json)
server/            Go server and its tests
scripts/           Playwright playthroughs (offline and live)
tests/             Vitest tests
```

---

# Part 3 — Open questions and next steps

## 3.1 Open questions

- Should the prosecution object during the defense's direct beyond leading questions
  (hearsay, speculation, relevance)? And should the player get to object during the People's
  direct?
- Should the jury be its own agent (several juror personalities) or stay a roll?
- How long should a case run? A shoplifting case takes about 20 minutes; a serious felony
  might take an evening.
- When should the prosecutor withdraw an offer?
- Theories of the case (like Disco Elysium's Thought Cabinet): which voices they'd change,
  and how.
- Fee negotiation at intake, and expert witnesses who cost money.

## 3.2 Next steps

- [ ] Per-player limits and an API spend cap before wide public sharing (L19)
- [ ] Backups of the Railway saves volume
- [ ] Objections during trial, both ways (beyond leading and facts not in evidence)
- [ ] Expert witnesses and defense investigators that cost money
- [ ] A difficulty setting (e.g. an expert mode that rewards citations)
- [ ] Better portraits; a share thumbnail
- [ ] More handwritten cases to tune the generator against
