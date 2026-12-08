# Mens Rea

A legal-procedural CRPG in the spirit of Disco Elysium. You play a struggling criminal
defense lawyer in San Pedro and the Port of Los Angeles, under real (simplified) California law.
AI agents play every client, witness, prosecutor and judge, plus the skill "voices" in
your head. You take each case through intake, discovery, pretrial motions, plea
bargaining, trial and verdict.

- **Design:** `docs/design.md` is the source of truth (it replaced the Notion page). Change the
  design in the same commit as the code, and add new decisions as D#.
- **Lessons:** `docs/lessons.md` lists every failure so far with its cause and its guard. Read it
  before changing the harness, the proxy, scoring or layout. When something breaks, add a
  lesson, add a test named after it if it can be tested (`L20: ...`), then fix it.

## The one rule

**The engine owns the facts; agents own the words.** An agent may never invent evidence,
decide a dice check, or change an outcome. Facts reach the player only through the
`reveal_fact` tool, and the engine decides whether a fact can come out. Agents never see
a case's hidden truth, only the facts the engine lets that character know.

## Stack

- TypeScript, Vite, plain DOM (no framework). Phone-first layout.
- Two hosts, chosen at boot (`getAgent`, `openStore`):
  - **Self-hosted** (`server/`, Go stdlib only, Docker): serves `dist/`, proxies
    `/api/claude` to the Claude API with the server's key (tier -> model, max_tokens caps,
    optional `ACCESS_CODE`, per-IP and daily limits), and stores saves as JSON files under
    `DATA_DIR/players/<player id>/`. Client: `ApiAgent` (streams SSE, runs tool rounds in
    the browser) and `ServerStore` (player id doubles as a sync code).
  - **Claude artifact**: AI via the `sample` capability (player's account), saves via the
    `db` capability, localStorage fallback.
- With neither, the game runs on `MockAgent` with placeholder dialogue so every screen can
  still be exercised.

## Layout

```
src/engine/    pure game logic: types, legal code, dice, case strength, phases, validator
src/harness/   Agent interface, SampleAgent (in-app Claude), MockAgent, prompts, conversation loop
src/store/     Store interface: DbStore (artifact db), ServerStore (Go server), LocalStore
server/        Go server: static files, Claude API proxy, save files (stdlib only)
src/main.ts    boot and screen dispatch
src/ui/        state (shared, setters only), flow (save/load/follow-ups), conversation,
               argue (composer, bluffs, commentary), sheets, words (courtroom wording),
               kit, styles
src/ui/screens title, office, case (intake/discovery), motions, plea, trial (+ verdict)
content/       handwritten cases and the legal code (JSON)
tests/         vitest unit tests for the engine
docs/          design (source of truth) and lessons
```

## Commands

- `npm run dev` — local dev server (MockAgent)
- `npm test` — engine unit tests
- `npm run build` — typecheck + build to `dist/` (served by the Go server, or published as the artifact)
- `cd server && go test ./...` — server tests
- `docker compose up -d --build` — self-hosted, needs `.env` (see `.env.example`)
- `python3 scripts/playthrough.py URL` — every phase at phone size against a build with no
  server (MockAgent); check the screenshots for layout (L5)
- `python3 scripts/live_trial.py https://mens-rea.up.railway.app/` — the trial against real
  Claude; run it after changing prompts, tiers, the proxy or the agent loop (L8)
- `npx vite-node scripts/calibrate_scoring.ts https://mens-rea.up.railway.app/` — replays
  plain-English versions of real rulings through the scorer; run it after changing the scorer (L31)

## Models (see `src/harness/models.ts`)

| Role | Tier | API model (self-hosted) |
| --- | --- | --- |
| Witnesses, clients, police, inner voices, narration | quick | claude-haiku-5-5 |
| Argument evaluator, motion clerk | default | claude-sonnet-5-5 |
| Case generator | complex (16,000 tokens), effort low | claude-sonnet-5-5 |

Keep most calls on `quick` (cheap, ~1 s per tool round). The server turns thinking off on
quick calls, because Haiku 5.5's thinking counts toward the 1,024-token cap (L7). `default`
thinks first and can take 5–60 s, so use it only where judgment matters and show progress
while it runs. Thinking counts toward every tier's budget: before giving a model a big job,
replay the real prompt and check `stop_reason` (L28).

## Conventions

- Engine code is pure and unit-tested; UI never mutates game state directly, it calls
  engine functions. Scorers return the `Effect` they applied; the UI formats it, never
  recomputes it (L4).
- Screens only draw: no model calls or document writes while rendering. Work a phase needs
  goes in `followUp()` (`src/ui/flow.ts`) (L25). Shared UI state lives in `src/ui/state.ts`
  and changes only through its setters.
- Case files are validated (`src/engine/validate.ts`) before they reach the board, and
  never edited after that.
- Transcripts and legal documents are append-only.
- Everything shown to the player from a model, the db or a case file is text: set it with
  `textContent` or escape it.
- Tone (D13): grounded with some grimness, occasional humor, real moral dilemmas. Adult
  audience (D17). Difficulty (D18): fair but tough; a better outcome for a guilty client
  counts as a win.
- Numbers in `src/engine/rules.ts` are first drafts for tuning.
- Law is real California law, simplified for play (D20): Penal Code, Evidence Code, CALCRIM
  and key cases (Miranda, Seibert, Brady, Trombetta, Estes). Rule ids in
  `src/engine/rules.ts` are what motions and arguments cite; charges must use them too.
  Never invent statutes or case law, in code or in prompts.
- Open-ended play (D22, D23, D42): no menus for investigation or motions, and no time limit on discovery. Records subpoenas wait sealed at the court until the judge releases them (D43). Free text goes to an
  agent that matches it against the case's hidden leads, people and motions; the engine
  applies the result. Unmatched requests never create facts. Witness statements recorded in
  interviews are testimony on the board, capped per witness.
- Motions (D27, D31): target = 11 + 3 x (legal bar - argument score); the bar is the law's
  demand on these facts (`legalBar`), the argument is how well the player made it. Show both
  and the number needed, then the judge rules on one roll (no separate Roll button).
- Trial (D29, D30, D35, D36): the People call their witnesses in their order and the direct
  comes before each cross; examinations have no question limit; the defense files a witness
  list, examines its own witnesses (leading draws an objection, ruled with the testimony so far
  in view; a hostile witness may be led, D38), and the engine decides what
  the People's cross brings out (`prosecutionCross`); agents only narrate it.
- Trial record (D39): a closing argues only from `trialRecord` (People's evidence, testimony on
  the stand, admitted exhibits). Records found through leads are exhibits: listed with the
  witness list and in evidence once it's filed, on the custodian's affidavit (`admitExhibits`, D44). The judge rules on releasing subpoenaed records in chambers, on one roll (D45). On the
  stand, exhibits in evidence (`exhibitsInEvidence`) are shown to witness and jury (D40).
- Scoring (D37): one question per kind of argument, does it clear the bar for its purpose; the
  rubric checks explain the score, never add up to it. Falling short costs half what clearing earns.
- Bluffing (D25, D34): score arguments as made; the People object to claims outside the case
  notes and the judge rules at once on a hidden roll (`challengeClaims`); no back-and-forth.
  Only new facts count (never inferences); at most 2 objections per argument; every objection
  shows its ground, the ruling and the reason (L29).
- Every roll is the player's (D34): the other side never rolls, success is always good for
  the player, green; failure red.
- Strength sign: `strengthShift > 0` hurts the defense. Test the direction of every new
  effect (L4).
- Phone layout (L5): opaque sticky bars, conversations stay pinned to the last line, streamed
  text only grows (L2), dice before a reply and findings after it (L3), one visible roll per
  decision (L6).
- Commentary (D26, replaces the coach in D21): no hints before the player argues. After each
  ruling or verdict, the player sees commentary: rubric checks, what worked, what hurt it, and
  the specific California law that governed. Saved to Documents.
