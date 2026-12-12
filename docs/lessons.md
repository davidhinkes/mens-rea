# Lessons learned

Every bug, failure and wrong turn worth remembering, with its root cause and what now guards
against it. A guard is either a **test** (named with the lesson id, so a failing test points
here) or a **rule** (something to check by hand, also listed in `CLAUDE.md` when it's a
convention).

**When something breaks:** add a lesson here. Write a test for it if it can be tested, name
the test after the lesson (`L14: ...`), and only then fix it. If it can't be tested, write
the rule a reviewer would need to catch it next time.

| Id | Area | Guard |
| --- | --- | --- |
| L1 | API: empty text after tool use | test |
| L2 | Streaming text vanished | test |
| L3 | Findings shown before the line that revealed them | rule + playthrough |
| L4 | Good arguments helped the prosecution | test |
| L5 | Clipped and overlapping text on phones | rule + playthrough |
| L6 | Two rolls for one motion | rule (D31) |
| L7 | Model thinking used up the reply budget | test (server and client) |
| L8 | Offline tests passed while the live game failed | rule + live script |
| L9 | Slow calls blamed on the wrong thing | server timing log |
| L10 | Offline mode silently broke for new AI roles | test |
| L11 | Ruling read from the judge's words | test |
| L12 | Invented or misnamed law | test + validator |
| L13 | Private notes read wrong in court | test + code |
| L14 | Game rules that came from player feedback | rule |
| L15 | Hosting on Railway | rule |
| L16 | Docker builds in the sandbox | rule |
| L17 | Browser test scripts | scripts |
| L18 | Claiming access we didn't have | rule |
| L19 | An open server spends our API key | rule + limits |
| L20 | The other side's rolls shown as your success | test |
| L21 | Why a roll couldn't succeed was never shown | test |
| L22 | Per-IP limit could be dodged with a header | test (server) |
| L23 | Per-IP records grew forever | code |
| L24 | Two saves of one key shared a temp file | test (server) |
| L25 | Verdict epilogue could be written twice | rule |
| L26 | One tap replaced a saved career | rule |
| L27 | Toasts covered the reply box in conversations | CSS + playthrough |
| L28 | The case generator thought away its budget and never wrote a case | tests (server and client) |
| L29 | Too many objections, and no reason given | tests |
| L30 | Speak button did nothing on David's phone | browser simulations + rule |
| L31 | Scoring felt harsh | calibration script + test |
| L32 | Witnesses said "ask me the proper way" and narrated the game | test + prompt rule |
| L33 | A queued save could land on another career (#2) | test |
| L34 | A reload reopened the closing (#3) | playthrough check + rule |
| L35 | Malformed generated cases slipped past the validator (#4) | tests |
| L36 | A motion effect without an amount made case strength NaN (#9) | tests |
| L37 | Leaving during deliberation could roll two verdicts (#8) | test + playthrough check |
| L38 | A failed save could drop a case off the board (#7) | tests |
| L39 | Released records had nowhere to be reviewed | tests + playthrough check |

## L1. Empty text blocks after a tool call (Dec 2026)

**What happened.** Players often saw "Claude couldn't answer just now." The server log showed
`400 messages: text content blocks must be non-empty`.

**Cause.** When a character called a tool without saying anything first, the browser sent that
round's empty text block back to the API on the next round. The API rejects empty text.

**Guard.** `assistantContent` drops blank text blocks, and `toApiMessages` skips empty turns.
Test: `tests/api.test.ts` "empty text".

## L2. A streaming reply lost its opening (Dec 2026)

**What happened.** A flash of dialogue appeared, then got replaced.

**Cause.** `cleanReply` kept only the last two paragraphs, and it ran on every streamed chunk.
When a reply grew past two paragraphs (often across tool rounds), the start disappeared.

**Guard.** Streamed text may only grow. `cleanReply` keeps every paragraph and shows repeated
ones once. Test: `tests/reply.test.ts`, including a check that the output is prefix-stable
as the stream grows.

## L3. Findings appeared before the line that revealed them (Dec 2026)

**What happened.** "New finding: ..." showed up before the character had said anything, which
spoiled the line. The saved transcript stored the finding before the reply.

**Cause.** Tool events were rendered the moment they fired, and the reveal tool fires before
the model writes its words.

**Guard.** Rule: in conversations, dice rolls go before the reply (they decide it). Findings,
record notes and "the jury heard it" go after it, in the order they happened. The prompt asks
characters to call reveal tools first and then reply once. Checked by `scripts/playthrough.py`
and `scripts/live_trial.py`.

## L4. Good trial arguments strengthened the prosecution (Dec 2026)

**What happened.** A strong opening, cross or closing raised the People's case strength, which
made the verdict harder. The commentary even printed "prosecution's case +6", so it looked
deliberate.

**Cause.** A sign error: `strengthShift` is positive when it hurts the defense, and the trial
scorers added `(score - 3) * k` instead of subtracting it.

**Guard.** One convention, stated in the code: `strengthShift > 0` is worse for the defense.
Every new effect gets a test of its direction. Scorers return the `Effect` they applied, and
the commentary only formats it, so the screen can't drift from the math. Tests:
`tests/trial.test.ts` "L4: trial arguments" and "L4: scorers report exactly what they
applied".

## L5. Clipped and overlapping text on phones (Dec 2026)

**What happened.** Text looked overwritten under the case header. The last line of a
conversation was cut off. A toast covered a sheet's title. Long titles could run under ink
stamps.

**Causes.**
- The sticky case header was slightly transparent.
- Conversations scrolled to the bottom before the header changed height ("0 questions left"
  wraps a line).
- Toasts sat at the top over titles and stacked on each other.
- Absolutely positioned stamps had no space reserved next to the title.
- `100vh` is taller than the visible area on phones.

**Guard.** Rules:
- Sticky and fixed bars have opaque backgrounds.
- Conversation views re-pin to the bottom whenever their content or header changes
  (`requestAnimationFrame` after layout).
- Toasts stack above the bottom tabs.
- Stamps next to a title are inline, or the title reserves space.
- Full-height views use `dvh` with a `vh` fallback.
- Show results in a sheet that opens at once with a "thinking" line. Don't put a toast over
  it.

Check: run `scripts/playthrough.py` and look at the screenshots at 390×844 before shipping UI
changes.

## L6. Two rolls for one motion (Dec 2026)

**What happened.** The player saw a bluff-check die and then had to press **Roll** for the
ruling, and couldn't tell what each roll was for.

**Guard.** Rule (D31): one decision, one visible roll. Secondary checks such as a bluff check
show inline as a line with its dice math. The deciding roll runs without a button, after the
numbers are on screen.

## L7. Model thinking used up the reply budget (Dec 2026)

**What happened.** Some character replies came back empty ("Claude produced no text") or cut
off. The People's direct examination fell back to a one-line placeholder about 4 times in 5.

**Cause.** Claude Haiku 5.5 thinks by default, and thinking counts toward `max_tokens`. The
quick tier's 1,024-token cap was spent on thinking, ending in `stop_reason: max_tokens` with
little or no text. The browser also turned thinking blocks into empty text blocks.

**Guard.** The server sends `thinking: {type: "disabled"}` on the quick tier only. Sonnet 5.5
rejects "disabled", and its 8,000-token cap leaves room to think. The client skips thinking
blocks.

Tests:
- `server/main_test.go` `TestThinkingSettingsPerTier`
- `tests/api.test.ts` "thinking blocks"

Rule: when a model, tier or `max_tokens` changes, read that model's docs on thinking defaults
first, then run `scripts/live_trial.py`.

## L8. Offline tests passed while the live game failed (Dec 2026)

**What happened.** The offline playthrough (MockAgent) passed every screen while L7 broke the
live game.

**Cause.** Mocks return well-formed answers instantly. They can't reproduce model behavior,
token limits or the proxy.

**Guard.** Rule: any change to prompts, tiers, the proxy or the agent loop gets a live run
(`scripts/live_trial.py` against a deployed server), and a look at the server log's timing
lines. Offline runs are for layout and flow, not for model behavior.

## L9. Slow calls blamed on the wrong thing (Dec 2026)

**What happened.** Two 64-second calls looked like the game hanging. They were the case
generator (Sonnet, about 50 KB of output) writing the next case in the background on the
office screen.

**Guard.** The server logs every Claude call: tier, model, time to first byte, total time and
bytes. Rule: read the logs before guessing. Long calls only run where the UI shows progress,
or in the background.

## L10. Offline mode silently broke for new AI roles (Dec 2026)

**What happened.** This was found by audit, not by a player. Each structured AI call names a
mock role. A role MockAgent doesn't handle gets a generic placeholder, and that screen breaks
offline with no error. The character JSON fallback was one such gap.

**Guard.** Test: `tests/guards.test.ts` "L10" finds every `agent.json` call in the director
and checks MockAgent answers its role. Only the case generator may refuse, and it does so
loudly.

## L11. A ruling read from the judge's words (Dec 2026)

**Cause.** The motions list decided its GRANTED/DENIED stamp with `body.includes("GRANTED")`,
which also matches the judge's narration.

**Guard.** `rulingGranted` reads only the `ORDER:` line. Test: `tests/guards.test.ts` "L11".

## L12. Invented or misnamed law

**Rule from the start (D20).** Never invent statutes or case law, in code or prompts.

**Guard.**
- Charges must use rule ids from `LEGAL_CODE` (validator).
- Every motion, charge and trial rule the UI and prompts rely on must exist. Test:
  `tests/guards.test.ts` "L12".
- New law is added to `src/engine/rules.ts` first, with a real citation, then used.

## L13. Private notes read wrong in court (Dec 2026)

**What happened.** On the People's cross, the line read "the jury heard Ruth admits to you she
took the antibiotics". Facts are written as the lawyer's private notes.

**Guard.**
- `inCourtText` rewrites "admits to you" and similar phrases when a fact is said in court.
- Defense-side characters need a `weakness` for the People's cross. The generator prompt asks
  for one. Test: `tests/guards.test.ts` "L13" for the handwritten case.
- Rule: write facts as notes, but expect them to be shown in court too.

## L14. Game rules that came from player feedback

These were wrong in early builds and corrected after David played them. Keep them:

- **Openings are never objected to.** An opening previews evidence; claims beyond the notes
  become promises checked at closing (D25).
- **No coaching before the player argues.** Commentary comes after the ruling (D26).
- **No penalty for not citing statutes.** Plain-English reasoning scores fully (D24).
- **No menus for investigation or motions** (D22, D23).
- **The target number reflects argument quality against the legal bar** (D27): an excellent
  argument for an impossible remedy can fail, and a weak one for an easy remedy can pass.
- **Bluffing is allowed but the other side can call it** (D25). Score arguments as made.

## L15. Hosting on Railway (Dec 2026)

- Railway rejects a Docker `VOLUME` instruction. Use a Railway volume, and keep `VOLUME` out
  of the Dockerfile.
- Railway volumes mount as root while the container runs as a non-root user, so saves failed.
  Fix: `RAILWAY_RUN_UID=0`.
- Renaming the Railway domain retires the old address immediately. Tell players the new link.
- Health check: `/api/health` reports `claude`, `store` and `auth`. Check it after every
  deploy.

## L16. Docker builds in the sandbox (Dec 2026)

`npm ci` inside `docker build` failed in the cloud sandbox (network; "Exit handler never
called"). It works on real machines and on Railway. To verify the image in the sandbox,
build `dist/` outside Docker and test the Go and runtime stages with it.

## L17. Browser test scripts (Dec 2026)

- Playwright `text=` selectors also match paragraphs. Scope them to buttons
  (`button:has-text(...)`, `.composer >> text=Ask`).
- Against a live model, wait for state (no `.thinking` or `.typing`, dice overlay handled)
  instead of fixed sleeps.
- Start a throwaway static server for each run and record its pid, so it's always cleaned up.
- Both scripts are in `scripts/`. Page errors fail the run.

## L18. Claiming access we didn't have (Dec 2026)

Claude told David it could read players' saves in the artifact database, then had to correct
itself: the per-player subtree is private, even from the artifact's owner. Rule: check a
platform capability's documentation before saying what it allows.

## L19. An open server spends our API key (Dec 2026)

The access code was removed so anyone can play. Every call now bills David's Anthropic key.

**Guard.**
- The server enforces 30 calls a minute per IP and `DAILY_REQUEST_LIMIT` (default 3,000) in
  total.
- Rule: keep both limits on whenever the server is public, and set a monthly spend limit on
  the key in the Anthropic Console before sharing widely.
- To lock the server again, set `ACCESS_CODE` in Railway.

## L20. The other side's rolls shown as your success (code review, Dec 2026)

**What happened.** When the prosecution caught a bluff, the dice line read "Deputy DA ... checks
the record: ... success" in green, which looks like good news. It was their success.

**Guard.** First, rolls by the other side were marked `against` and worded "against you".
That still confused David, so the other side no longer rolls at all (D34). Objections are ruled on at
once on a hidden roll of the player's, and success is always green. Tests:
`tests/guards.test.ts` "L20". Rule: never add a roll for an opponent; keep rulings to one step.

## L21. Why a roll couldn't succeed was never shown (code review, Dec 2026)

**What happened.** A motion argued at 1/5 can't win even on a natural 20. The code added an
"Argument too weak to win" modifier with value 0, but `check` drops zero-value modifiers, so
the player saw a 20 fail with no reason.

**Guard.** `check` sets `note` on a roll that can't succeed, and the dice overlay and dice
lines show it. Test: `tests/guards.test.ts` "L21".

## L22. Per-IP limit could be dodged with a header (code review, Dec 2026)

**What happened.** The server took the first `X-Forwarded-For` entry as the caller's address.
Clients control that entry, so a script could send a new fake address each call and never
hit the 30-a-minute limit. This mattered once the server went public (L19).

**Guard.** Use the last entry, which Railway's proxy appends. Tests: `server/main_test.go`
`TestClientIPUsesProxyEntry`, `TestPerIPLimitCantBeDodgedWithAFakeHeader` (both fail on the
old code). Rule: if the hosting changes to more than one proxy hop, revisit `clientIP`.

## L23. Per-IP records grew forever (code review, Dec 2026)

Every caller's address stayed in memory for the life of the process. The map now resets with
the daily count.

## L24. Two saves of one key shared a temp file (code review, Dec 2026)

Saves wrote `<key>.json.tmp` and renamed it. Two saves of the same key at once (two devices on
one sync code, or a retry) could write that file together and leave broken JSON. Each save
now writes its own temp file (`writeAtomic`). Test: `server/main_test.go`
`TestConcurrentSavesStayValid`. It didn't reproduce the race on the old code in 20 parallel
writes, so it's a guard, not a proof.

## L25. Verdict epilogue could be written twice (code review, Dec 2026)

The verdict screen asked Claude for the epilogue while rendering, and saved it when the reply
came. Two renders before the reply meant two requests and two "Epilogue" documents. The plea
screen did the same with the offer, and then edited the saved offer document when the
prosecutor's words arrived, breaking append-only documents.

**Guard.** Screens only draw. Model calls a phase needs run from `followUp()` in
`src/ui/flow.ts` after each save and at boot, once per job. The offer document is written
once, complete. Rule: never call a model or write state inside a screen function; add the job
to `followUp()` instead.

## L26. One tap replaced a saved career (code review, Dec 2026)

"Start a new career" on the title screen went straight to character creation, and creating a
character overwrote the saved career with no warning. It now takes a second tap that names
whose career will be replaced.

## L27. Toasts covered the reply box in conversations (Dec 2026)

Toasts were moved to the bottom (L5), but a full-screen conversation keeps its reply box at
the bottom, so a "New finding" toast sat on top of it. While a conversation is open, toasts
now show under its header. Seen in `scripts/playthrough.py` screenshot `06c-again.png`.

## L28. The case generator thought away its budget and never wrote a case (Dec 2026)

**What happened.** "Drafting a new case file..." sat for two minutes and nothing came back.

**Causes.**
- Sonnet 5.5 thinks by default, and thinking counts toward `max_tokens`. On the case prompt
  it spent all 8,000 tokens of the default tier thinking (`stop_reason: max_tokens`, no text).
  The generator retried once, about 70 seconds per attempt, then failed. Same failure as L7,
  on the other tier.
- The generator asked for low effort, but the server never forwarded `effort`, so the request
  did nothing.
- The prompt's case types wrote "PC 459" and "PC 532/487" where the legal code says
  "PC 459/460" and "PC 532 / 487", so even a finished case could fail validation and cost a
  retry.

**Guard.**
- The server forwards `effort` (low/medium/high) as `output_config.effort`. A call can ask for
  `thinking: "off"` (Sonnet: `between_tools`).
- The generator runs on the complex tier (16,000 tokens) at low effort: about 31 seconds to a
  valid case in live runs.
- Case types carry exact ids. `resolveRuleId` repairs near misses before validation.
- The office shows the step and a running clock while a case is written.

Tests: `server/main_test.go` `TestEffortAndThinkingOff`; `tests/guards.test.ts` "L28".

Rule: before giving a model a big job, replay the real prompt against the API and check
`stop_reason` and `output_tokens` (L8).

**Also.** A shell command piped `go test` into `tail`, which hid a failing test, and the
commit went out. Railway's build runs the tests and refused it. Rule: run test commands with
`set -o pipefail`, or don't pipe them.

## L29. Too many objections, and no reason given (Dec 2026)

**What happened.** Closings drew a string of objections, each the same canned "facts not in
evidence. Sustained." The player couldn't tell what was wrong or why the judge agreed.

**Causes.**
- The scorer listed anything it couldn't match to the notes, including reasonable inferences
  and characterizations ("a desperate grandmother"), which are fair argument in a closing.
- The prosecution objected to every listed claim. Real prosecutors pick their spots.
- The objection and ruling were fixed strings. The claim's reason was never asked for, so
  there was nothing specific to say.

**Guard.**
- The scorer lists only specific new facts (at most 3), never inferences, characterizations
  or reasonable-doubt argument. Each comes with `why`: the note involved and what it shows or
  lacks.
- The People object to at most `MAX_OBJECTIONS` (2) per argument, contradictions first. The
  rest go unchallenged and cost nothing.
- Each objection shows as an exchange: the ground (facts not in evidence, misstating the
  evidence, assumes facts), the judge's ruling with the reason, the dice and the rule
  (CALCRIM 222 for argument, EC 765/767 for questions). Promises from the opening that went
  unkept show the same way.
- These appear inline, and the closing waits for the player before the verdict.

Tests: `tests/guards.test.ts` "L29".

## L30. Speak button did nothing on David's phone (Dec 2026)

**What happened.** Tapping Speak showed "Stop", but no words appeared.

**Likely causes** (we can't see the phone, so these are covered rather than proven):
- On iPhone, Safari's recognizer ends at the first pause even when asked to keep listening.
  The code treated that end as final.
- Inside another app's built-in browser (a link tapped in the Claude app or a mail app), iOS
  doesn't offer speech recognition, but the API can still appear to exist. Nothing happens.
- Errors other than "blocked" were silent.

**Guard.**
- On iOS each session runs to a pause and the button starts another, keeping what was heard,
  until the player taps Stop.
- Every failure says what happened and what to do, including "open it in Safari itself". A
  session that ends with nothing heard says so.
- The box shows "Listening... talk now", and after 5 silent seconds a hint appears.

**Confirmed cause (David's phone): Chrome on iPhone.** Apple lets only Safari use its speech
recognizer. Chrome, Firefox, Edge and the Google app on iPhone expose the API, but every
attempt fails. The Speak button is now hidden in those browsers (`blockedIOSBrowser`); the
keyboard's mic still works there.

**Later:** the Speak button was removed altogether (D33). The keyboard's mic covers every
browser, so there is nothing of our own to break.

Checked with stand-in recognizers in a browser that behave like iPhone Safari and like a
blocked in-app browser. Rule: a real-device check is the only proof here; ask the player
which browser they're in.

## L31. Scoring felt harsh (Dec 2026)

**What happened.** David found arguments scored lower than they deserved.

**Causes.**
- One rubric for everything: every argument was checked for a legal reason and a remedy,
  which a cross-examination or an opening can't have.
- The scorer judged every dimension, so a strong argument missing one element was marked down.
- Penalties were lopsided: a 2 cost 5 on the roll while a 4 earned 4, and a weak closing pushed
  the People's case up as far as a strong one pulled it down.
- The scorer also marked arguments down for not rebutting all of the People's evidence, which a
  jury argument never has to do (CALCRIM 220).

**Guard.**
- One question per kind of argument: does it clear the bar for its purpose (D37)? The checks
  only explain the score.
- Falling short costs half of what clearing the bar earns (`swing`, `SCORE_MOD`). Test:
  `tests/trial.test.ts` "D37".
- `scripts/calibrate_scoring.ts` replays plain-English versions of real rulings and checks the
  scores. Rule: run it after any change to the scorer prompt; expect at most one miss in a run.

## L32. Witnesses said "ask me the proper way" and narrated the game (Dec 2026)

**What happened.** When a witness held something back, they said things like "ask me the
proper way". David took it for a legal procedure he was missing (a subpoena?). Witnesses also
sometimes said "this is the guarded topic, so I'll check whether I open up", refused and then
told everything in the same reply, or said a paragraph twice.

**Causes.**
- The refusal text the engine sent back ("they haven't shown you what would make you talk",
  "the lawyer has not earned this yet") described the mechanic, and the model repeated it.
- The model wrote words before calling `reveal_fact`, and those streamed to the player.
- After `record_statement`, the loop asked the model to continue, and it repeated its reply.

**Guard.**
- Refusals say how a real person holds back (`CLAM_UP`): change the subject, a non-answer,
  "I don't remember", defensive, quiet. The character card forbids talking about how to get
  them to talk, or about checking, tools or the game.
- `preambleTools`: words written in the same step as a `reveal_fact` call are dropped, and a
  step's words are only shown once nothing can withdraw them (L2).
- `finalTools`: a step that has replied and only records a statement or offers choices ends the
  turn. Tests: `tests/api.test.ts` "L32". Rule: any tool the model must call before replying
  goes in `preambleTools`; any it calls after goes in `finalTools`.

## L33. A queued save could land on another career (Dec 2026, #2)

**What happened.** A review found that a save waiting behind a slow one, after the player switched
sync codes, was written to the new code's career.

**Cause.** The store looked up its player id and serialized the game state when the save ran,
not when it was queued. Switching codes changed the id on the same store object.

**Guard.** Saves fix their destination and data when queued, and each sync code gets its own
store (`ServerStore.player` is read-only). Test: `tests/guards.test.ts` "L33". Rule: anything
queued for later captures what it needs at enqueue time.

## L34. A reload reopened the closing (Dec 2026, #3)

**What happened.** After delivering the closing, a reload before the jury went out showed the
closing box again. Submitting it again added a second closing document and applied its objections
and score twice.

**Causes.**
- The step only moved past the closing when the verdict came in, so the save held the closing's
  effects but no record that it was delivered.
- The objection check, and the broken-promise rebuttal, each saved partway through, so a reload
  could keep some effects of an argument and still offer it again.

**Guard.** The closing's effects and `trialStep = "deliberation"` are saved in one save, and
deliberation has its own screen to resume from. `checkBluffs` never saves; each screen saves once
its whole action is done. The verdict and its document are saved together. Check:
`scripts/playthrough.py` reloads after the closing and fails if it reopens. Rule: an action's
effects and the step that records it was taken are saved together, once.

## L35. Malformed generated cases slipped past the validator (Dec 2026, #4)

**What happened.** A case with `difficulty: 4` passed validation and then broke the office card.
A case with `leads: [null]` made the validator throw, so the generator never got a list of
problems to repair.

**Cause.** The validator checked references between ids but trusted the shape of each entry and
never checked some ranges.

**Guard.** A shape pass checks every list entry's required fields and types before anything
reads them, `difficulty` must be 1 to 3, and `validateCase` never throws: anything unexpected
becomes an error. Tests: `tests/guards.test.ts` "L35", including every field of the Vance case
set to junk. Rule: a validator reports, it never throws, and it checks shapes before references.

## L36. A motion effect without an amount made case strength NaN (Dec 2026, #9)

**What happened.** A review found that a generated motion with `{"kind": "strength"}` and no
`amount` passed validation. When the motion was granted, the engine added `undefined` to the
strength shift and case strength became `NaN`.

**Cause.** The L35 shape pass checked that `effects` was a list of objects, but not what each
kind of effect needs.

**Guard.** The validator checks each effect by its kind (`EFFECT_FIELDS`): `strength` and `jury`
need a finite number, `suppress` needs an evidence id, and an unknown kind is an error. Each error
names the motion and the effect, so the generator can repair it. Tests: `tests/guards.test.ts`
"L36". Rule: a union type in a case file is checked per variant, not just as "an object".

## L37. Leaving during deliberation could roll two verdicts (Dec 2026, #8)

**What happened.** A review found that pressing "The jury retires to deliberate", going to the
office and back before the jury returned, and pressing it again saved two jury rolls and two
Verdict documents.

**Cause.** Each press checked for a result before its 1.2-second wait, so both got past the check.

**Guard.** `rollVerdict` commits the verdict once: when the case already has a result it returns
it with no dice and rolls nothing. Starting deliberation again while one is under way joins it
instead of starting another (`deliberations` in `src/ui/screens/trial.ts`). Tests:
`tests/guards.test.ts` "L37"; `scripts/playthrough.py` leaves and returns mid-deliberation and
fails on more than one jury roll or Verdict document. Rule: check that an outcome is still
undecided where it is committed, after any wait, not only before it.

## L38. A failed save could drop a case off the board (Dec 2026, #7)

**What happened.** A review found that if the career saved after taking a case but the case's
progress failed to save (a server 500, say), a reload cleared the career's pointer to the case,
and the case was already gone from the board. It was nowhere.

**Cause.** The career and the progress were separate documents written by separate calls, so one
could succeed without the other.

**Guard.** One `game` document holds the career and the open case's progress, written in one call
(D41, `src/store/snapshot.ts`). A failed write leaves the last whole save. Older saves still load;
an open case with no saved progress reopens as it was when taken. Tests: `tests/guards.test.ts`
"L38". Checked in a browser against a fake save server that fails the write after "Take the
case". Rule: state that must agree is saved in one write.

## L39. Released records had nowhere to be reviewed (Dec 2026)

**What happened.** David subpoenaed the gate camera footage in a generated case, gave his
reason, and the judge released it, but he found nothing to review. Then he asked his
investigator to review the footage four times; each time it refused, saying the video was still
sealed, and once suggested a Pitchess motion (which is only for officers' personnel files).

**Cause.** Three things. The release only showed facts new to the player, once, as a line on the
screen; nothing kept the records as something to reread. The investigator's prompt didn't say
which records had been released, so it treated "review the footage" as a fresh request for sealed
material. And the generator wrote the footage's fact as a witness's admission ("Lim admits the
frame shows..."), so it didn't read as a record.

**Guard.** A release files a "Released records: ..." document with everything the records show,
even facts already known (`recordsBody`), shown in a Released records section of discovery and in
Documents. The investigator is told which records the lawyer has and which are still sealed, and
answers a request to review released records by restating what they show. The generator writes
records facts in the record's own terms. Older saves get the missing document on load
(`fileMissingRecords`). Tests: `tests/guards.test.ts` "L39"; the playthrough checks the section.
Checked live against David's own save. Rule: anything the player gets should stay somewhere they
can find it, and every agent that might be asked about it should know it exists.


## L40. A granted suppression motion was ignored by every later phase (Dec 2026, #13)

**What happened.** David won the Miranda/Seibert motion to suppress Ruth's station statement. At
the plea, the objection checker said nothing had been suppressed and sustained an objection to his
true statement that it had. At trial Officer Doyle recited the suppressed confession on the
People's direct. At closing the judge said the statement was "never in evidence," so Miranda
didn't apply.

**Cause.** The ruling only moved `pr.suppressed`, which filtered the board. No scorer was told a
motion had been granted, and the People's direct was written from the full prosecution file, with
the confession's words in it and a one-line "don't mention" note that Haiku ignored.

**Guard.** `courtRulings` lists granted orders; `rulingsText` goes into every `evaluate` prompt and
the plea offer. `prosecutionFileText(cf, pr)` replaces suppressed evidence with a suppression
notice, and the People's direct, cross and witnesses on the stand get `suppressedText`. Tests:
`tests/guards.test.ts` "L40". Rule: when the engine changes a fact, every prompt that could
contradict it must be built from the changed state, not from the case file.

## L41. Testimony on the stand wasn't in the trial record (Dec 2026, #14)

**What happened.** Both People's witnesses testified and David crossed them; Briggs said "I put a
hand out to stop her." The closing checker then sustained objections that these witnesses "never
testified," and the opening-promise check punished him for it. The better the cross, the worse
the closing went.

**Cause.** `trialRecord` counted only exhibits, admitted facts and `court` statements, which exist
only if the witness's agent happened to call `record_statement` (capped). The People's direct was
never recorded at all.

**Guard.** `courtTestimony` builds a "Testimony of ... on the stand" item per witness from the
direct and cross transcripts, and `trialRecord` counts it as in evidence; the closing scorer is told
that anything said there is in evidence. Tests: "L41". Rule: the record of what happened comes from
the transcript, never from an agent's optional tool call.

## L42. A subpoena that matched nothing just stopped (Dec 2026, #17)

**What happened.** David subpoenaed the camera maintenance and repair logs. The investigator said
the subpoena was served "with a deadline to produce," and then nothing ever came back, and nothing
showed it was pending.

**Cause.** The request was treated as a dead end (kind "none"), but the narration described a
served subpoena with no ending, so the player waited for records that would never come.
(A matched subpoena goes sealed to the court and straight to the judge's review, D45.)

**Guard.** The investigator says whether the request was a subpoena; an unmatched one gets
`EMPTY_RETURN_TEXT` from the engine, and dead-end narration must say how it ends. Tests: "L42".
Rule: every request the player makes ends in a state they can see.

## L43. The plea offer invented another case's facts (Dec 2026, #15)

**What happened.** Deputy DA Strand's offer mentioned "the harbor camera," "copper fittings" and
"a dockworker," none of which are in Ruth's case. Separately, the counteroffer checker ruled that
nothing gave Ruth's age, though the People's file says "Ruth Vance, 61."

**Cause.** The offer prompt had only the case title and the harbor setting, so the model filled in
a plausible port case. The scorer's case notes left out the charge summary, where the age is.

**Guard.** `makeOffer` writes from `prosecutionFileText(c, p)` and the rulings, and may mention only
facts from that file. The scorer's notes start with the People's charge summary. Tests: "L43".
Rule: any model that talks about the case gets the case's facts, never just its title.

## L44. The header lagged a ruling (Dec 2026, #16)

**What happened.** After the suppression motion was granted, the header still showed the old case
strength and "3 left" until David went back to the motions list, and the filed motion's text sat
in the box.

**Cause.** The ruling is drawn into the composer's output; nothing redrew the header.

**Guard.** `refreshHeader()` redraws the header in place after a ruling or a counteroffer, and the
motion count and textbox update. Tests: "L44". Rule: an effect that lands mid-screen redraws every
number it changed.

## L45. One character wrote stage directions in the first person (Dec 2026, #18)

**What happened.** Officer Doyle's actions read "*rubs the back of my neck*" while everyone else's
were third person.

**Cause.** The card allowed "one short action in asterisks" without saying whose voice.

**Guard.** The card asks for third-person stage directions and never "I" or "my" inside the
asterisks. Tests: "L45".

## L46. The trial record took a detail from discovery (Dec 2026, #20)

**What happened.** In discovery Teo Marsh estimated he stood 15 feet away. On direct, asked where
he stood, he said "by the register" and gave no distance, yet the "On the record" note right after
put the 15-foot estimate in his trial testimony. The direct's scorer said, correctly, that he never
gave the distance, so the game showed the same detail as both in the record and missing from it.

**Cause.** On the stand the witness's agent could still call `record_statement`, and wrote its
summary from what it remembered of the case (its earlier talks with the lawyer), not from what it
had just said. Court summaries counted as evidence, so the closing could argue a discovery-only
fact as if the jury had heard it.

**Guard.** On the stand there is no `record_statement` tool and the card doesn't ask for one; the
transcript (`courtTestimony`, L41) is the only record of testimony. `trialRecord` leaves out court
summaries from older saves. Tests: "L46". Rule: the record of what someone said is what they said,
never a model's summary of it.

## L47. The commentary score ran into its explanation (Dec 2026, #21)

**What happened.** On the verdict page at 1600 px, the big "4/5" overlapped the first words of the
commentary note.

**Cause.** The score is a flex item, and the slash in "4/5" is a break point, so a long note
squeezed the score to the width of "4/" (24 px for 56 px of text), and the rest spilled over the
note.

**Guard.** `.score .big` doesn't shrink or wrap (`flex: none; white-space: nowrap`), and the note
beside it may shrink instead. Tests: "L47". Rule: a number next to flowing text gets a column that
can't shrink.

## L48. The prosecutor called the defense lawyer by the judge's name (Dec 2026, #22)

**What happened.** Right after Judge Okafor's ruling, Deputy DA Strand's plea offer addressed the
lawyer as "Mr. Okafor."

**Cause.** The offer prompt named the prosecutor and, through the rulings, the judge, but never the
defense lawyer, so the model took the only other name it had.

**Guard.** `castText(cf, career)` says who is who and how to address the lawyer ("counsel" or their
name, never the judge's). The offer and the motion narration use it. Tests: "L48". Rule: a prompt
where a character speaks to someone names that someone.
