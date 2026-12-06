import "./ui/style.css";
import vanceJson from "../content/cases/vance.json";
import {
  acceptPlea, addDoc, addLine, applyInvestigation, boardItems, brokenPromises, caseStrength, challengeClaims, type ClaimCheck, clientFollows, closeCase, counterPlea,
  evidenceWeight, fileMotion, knownCharacters, legalBar, motionForClass, motionMods, motionTarget, BAR_WORDS, newCareer, newProgress,
  pleaTierIndex, rollVerdict, scoreClosing, scoreCross, scoreOpening, setPhase,
  showToCharacter, startConversation, startingStrength, takeCase,
} from "./engine/game";
import { BACKSTORIES, MIN_WINNING_SCORE, SCORE_MOD, SKILL_INFO } from "./engine/rules";
import { PHASES, SKILLS, type BackstoryId, type Career, type CaseFile, type CaseProgress, type Conversation, type Line, type Skill } from "./engine/types";
import { validateCase } from "./engine/validate";
import { AgentError, getAgent, type Agent } from "./harness/agent";
import { characterTurn, classifyMotion, cleanReply, evaluate, generateCase, innerVoice, investigate, narrateRuling, promisesKept, speak, type ArgumentKind, type Score } from "./harness/director";
import { openStore, ServerStore, setPlayerId, validPlayerId, type Store } from "./store/store";
import { ApiAgent, accessCode, apiHeaders, serverHealth, setAccessCode, type Health } from "./harness/api";
import { diceLine, h, portrait, richText, showDice, startRain, toast } from "./ui/kit";

const vance = vanceJson as unknown as CaseFile;
const app = document.getElementById("app")!;
let agent: Agent;
let store: Store;
let career: Career | null = null;
const cases: Record<string, CaseFile> = { [vance.id]: vance };
let pr: CaseProgress | null = null;
let screen: "title" | "create" | "office" | "case" = "title";
let genStatus = "";
let health: Health | null = null;

// ---------- persistence ----------

const saveCareer = () => career && store.set("career", career).catch(() => toast("Couldn't save your career."));
const saveProgress = () => pr && store.set(`progress-${pr.caseId}`, pr).catch(() => toast("Couldn't save the case."));
const save = () => { saveCareer(); saveProgress(); };
const cf = () => cases[pr!.caseId];
const client = (c: CaseFile) => c.characters.find((x) => x.id === c.clientId)!;
const attitudeWord = (a: number) => ["Hostile", "Cold", "Wary", "Neutral", "Open", "Warm", "Trusting"][a + 3] ?? "Neutral";
const dollars = (n: number) => `$${n.toLocaleString()}`;

function show(el: HTMLElement) { app.replaceChildren(el); }
function rerender() {
  if (screen === "title") show(titleScreen());
  else if (screen === "create") show(createScreen());
  else if (screen === "office") show(officeScreen());
  else show(caseScreen());
}

function agentErrorText(e: unknown) {
  const code = e instanceof AgentError ? e.code : "upstream_error";
  if (code === "not_granted") return "Claude isn't allowed for this page. Allow it when asked, then try again.";
  if (code === "rate_limited") return "Claude is busy or you've hit a usage limit. Wait a moment and try again.";
  if (code === "refused") return "Claude declined to answer that. Try saying it differently.";
  if (code === "cancelled") return "Stopped.";
  return "Claude couldn't answer just now. Try again.";
}

// ---------- title ----------

function titleScreen() {
  const where = agent instanceof ApiAgent ? "this server's Claude API key" : "your Claude account";
  const saves = store.kind === "db" ? "synced to your Claude account" : store.kind === "server" ? "kept on this server" : "this browser only";
  const status = agent.mode === "claude"
    ? h("div", { class: "status" }, "Characters are played by ", h("b", null, "Claude"), ` using ${where}. Saves: `, h("b", null, saves), ".")
    : h("div", { class: "status" }, "Claude isn't available here, so characters are placeholders. Open this page in Claude, or run the server with an API key, to play for real.");
  return h("div", { class: "title-screen" },
    h("div", { class: "logo" }, "Mens Rea", h("small", null, "A Los Angeles legal drama")),
    h("p", { class: "intro" }, "Fog off the harbor, a stack of files on the desk, and a county that has already decided your clients are guilty. Find out what they meant to do."),
    h("div", { class: "stack", style: { maxWidth: "320px", margin: "0 auto", width: "100%" } },
      career ? h("button", { onclick: () => { screen = career!.activeCaseId && pr ? "case" : "office"; rerender(); } }, `Continue as ${career.name}`) : null,
      h("button", { class: career ? "ghost" : "", onclick: () => { screen = "create"; rerender(); } }, career ? "Start a new career" : "Begin")),
    status,
    store instanceof ServerStore ? syncPanel(store) : null);
}

/** Self-hosted saves are keyed by a player id; showing it lets you continue on another device. */
function syncPanel(st: ServerStore) {
  const input = h("input", { type: "text", placeholder: "Paste a sync code", autocomplete: "off", "aria-label": "Sync code" }) as HTMLInputElement;
  return h("details", { class: "frame small", style: { maxWidth: "420px", margin: "0 auto", textAlign: "left" } },
    h("summary", { class: "sc", style: { cursor: "pointer", color: "var(--brass)" } }, "Play on another device"),
    h("p", { class: "muted", style: { marginTop: "10px" } }, "Your sync code. Enter it on another device to pick up the same career. Keep it private: anyone with it can play your save."),
    h("div", { class: "row" }, h("code", { style: { wordBreak: "break-all", flex: "1" } }, st.player),
      h("button", { class: "ghost small", onclick: async () => { try { await navigator.clipboard.writeText(st.player); toast("Copied."); } catch { toast("Couldn't copy; select it instead."); } } }, "Copy")),
    h("div", { class: "row", style: { marginTop: "10px" } }, input,
      h("button", { class: "small", onclick: async () => {
        if (!validPlayerId(input.value)) { toast("That isn't a sync code."); return; }
        setPlayerId(input.value); st.player = input.value.trim();
        await loadSave(); rerender(); toast(career ? `Welcome back, ${career.name}.` : "No career on that code yet.");
      } }, "Use it")));
}

function accessScreen(retry: () => void) {
  const input = h("input", { type: "password", placeholder: "Access code", autocomplete: "current-password", "aria-label": "Access code" }) as HTMLInputElement;
  const go = async () => {
    setAccessCode(input.value);
    if (await accessOk()) retry(); else { toast("That code didn't work."); input.select(); }
  };
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") go(); });
  return h("div", { class: "title-screen" },
    h("div", { class: "logo" }, "Mens Rea", h("small", null, "A Los Angeles legal drama")),
    h("p", { class: "intro" }, "This server is private. Enter the access code to play."),
    h("div", { class: "stack", style: { maxWidth: "320px", margin: "0 auto", width: "100%" } }, input, h("button", { onclick: go }, "Enter")));
}

async function accessOk() {
  try { const r = await fetch("api/store/access-check-0000/probe", { headers: apiHeaders() }); return r.status !== 401; } catch { return false; }
}

// ---------- character creation ----------

function createScreen() {
  let pick: BackstoryId = "fallen_star";
  const name = h("input", { type: "text", placeholder: "Your name", maxlength: "40", autocomplete: "off", "aria-label": "Your name" }) as HTMLInputElement;
  const cards = (Object.keys(BACKSTORIES) as BackstoryId[]).map((id) => {
    const b = BACKSTORIES[id];
    const card = h("div", { class: "frame choice", role: "button", tabindex: "0", "aria-pressed": String(id === pick) },
      h("h3", null, b.name), h("div", { class: "tag" }, b.tagline), h("p", { class: "small" }, b.description),
      h("ul", { class: "perks" }, b.perks.map((p) => h("li", null, p))),
      h("div", { class: "skillbars" }, SKILLS.map((s) => h("div", null, SKILL_INFO[s].name, h("div", { class: "pips" }, "●".repeat(b.skills[s]) + "○".repeat(Math.max(0, 3 - b.skills[s])))))));
    const choose = () => { pick = id; cards.forEach((c) => c.setAttribute("aria-pressed", String(c === card))); };
    card.addEventListener("click", choose);
    card.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") { e.preventDefault(); choose(); } });
    return card;
  });
  const begin = async () => {
    if (!name.value.trim()) { name.focus(); toast("Give yourself a name."); return; }
    career = newCareer(name.value, pick);
    career.board = [vance.id];
    pr = null;
    await store.set(`case-${vance.id}`, vance);
    saveCareer();
    screen = "office"; rerender();
  };
  return h("div", { class: "stack" },
    h("h2", null, "Who hung the shingle?"),
    h("p", { class: "muted" }, "Your name goes on the office door. Your past decides how this city treats you."),
    name, ...cards,
    h("button", { onclick: begin }, "Open the office"),
    h("button", { class: "ghost", onclick: () => { screen = "title"; rerender(); } }, "Back"));
}

// ---------- office: the client board ----------

function topbar() {
  const c = career!;
  return h("div", { class: "topbar" },
    h("div", { class: "who" }, h("b", null, c.name), h("span", { class: "muted small" }, BACKSTORIES[c.backstory].name)),
    h("div", { class: "stat" }, "Reputation", h("b", null, String(c.reputation))),
    h("div", { class: "stat" }, "Money", h("b", null, dollars(c.money))));
}

function officeScreen() {
  const c = career!;
  const board = c.board.map((id) => cases[id]).filter(Boolean);
  const active = c.activeCaseId ? cases[c.activeCaseId] : null;
  const mail = h("button", { class: "ghost wide", disabled: agent.mode !== "claude" || !!genStatus, onclick: checkMail },
    genStatus || (agent.mode === "claude" ? "Check the mail for new clients" : "New clients need Claude"));
  return h("div", null,
    topbar(),
    agent.mode === "mock" ? h("div", { class: "offline" }, "Offline mode: characters are placeholders and every argument scores 3. Open this page inside Claude to play for real.") : null,
    active ? h("div", { class: "frame stack", style: { marginBottom: "18px" } },
      h("div", { class: "phase-name" }, "Open case"), h("h3", null, active.title),
      h("button", { onclick: () => { screen = "case"; rerender(); } }, "Back to the case")) : null,
    h("div", { class: "section-title" }, "Clients waiting"),
    board.length ? h("div", { class: "stack" }, board.map((b) => boardCard(b, !!active))) : h("p", { class: "muted" }, "Nobody's waiting. Check the mail."),
    h("div", { style: { marginTop: "16px" } }, mail),
    c.closed.length ? h("div", null, h("div", { class: "section-title" }, "Closed files"),
      c.closed.slice().reverse().map((x) => h("div", { class: "item nopic" }, h("div", null, h("b", null, x.title), h("span", { class: "meta" }, outcomeLabel(x.outcome))), h("span", { class: "muted small" }, dollars(x.fee))))) : null,
    h("div", { style: { marginTop: "36px", textAlign: "center" } }, h("button", { class: "ghost small", onclick: () => { screen = "title"; rerender(); } }, "Title screen")));
}

function outcomeLabel(o: string) {
  return ({ plea: "Plea deal", acquittal: "Acquitted", lesser: "Convicted of lesser charge", hung: "Hung jury", guilty: "Convicted" } as Record<string, string>)[o] ?? o;
}

function boardCard(b: CaseFile, busy: boolean) {
  const cl = client(b);
  const fee = b.fee.appointed ? `Court-appointed · ${dollars(b.fee.retainer)}` : `Retainer ${dollars(b.fee.retainer)} · bonus up to ${dollars(b.fee.bonusFull)}`;
  return h("div", { class: "frame clientcard" },
    portrait(cl.portraitSeed, cl.name),
    h("div", null,
      h("h3", null, cl.name), h("div", { class: "meta" }, `${b.charge.name} · `, h("span", { class: "stars", "aria-label": `difficulty ${b.difficulty} of 3` }, "★".repeat(b.difficulty) + "☆".repeat(3 - b.difficulty))),
      h("p", { class: "small", style: { margin: "6px 0" } }, b.blurb),
      h("div", { class: "meta" }, fee),
      h("div", { class: "row", style: { marginTop: "10px" } },
        b.fee.appointed ? h("span", { class: "stamp" }, "APPOINTED") : null, h("span", { class: "spacer" }),
        h("button", { class: "small", disabled: busy, onclick: () => beginCase(b) }, busy ? "Busy" : "Take the case"))));
}

async function beginCase(b: CaseFile) {
  takeCase(b, career!);
  pr = newProgress(b, career!);
  save();
  screen = "case"; rerender();
  if (b.fee.retainer) toast(`Retainer received: ${dollars(b.fee.retainer)}`);
}

async function checkMail() {
  if (!career || genStatus) return;
  genStatus = "Opening the mail...";
  rerender();
  try {
    const nc = await generateCase(agent, career, vance, (t) => { genStatus = t; if (screen === "office") rerender(); });
    cases[nc.id] = nc;
    await store.set(`case-${nc.id}`, nc);
    career.board.push(nc.id);
    saveCareer();
    toast(`New client: ${client(nc).name}`);
  } catch (e) {
    toast(e instanceof AgentError ? agentErrorText(e) : "The case that came in was a mess. Try again.", 4000);
  }
  genStatus = "";
  if (screen === "office") rerender();
}

// ---------- case screen ----------

const PHASE_NAMES: Record<string, string> = { intake: "Intake", discovery: "Discovery", motions: "Pretrial motions", plea: "Plea bargaining", trial: "Trial", verdict: "Verdict" };

function caseHeader() {
  const c = cf(), p = pr!;
  const s = caseStrength(c, p);
  const idx = PHASES.indexOf(p.phase as never);
  return h("div", { class: "casehead" },
    h("div", { class: "row" }, h("h2", { class: "spacer" }, c.title), h("button", { class: "ghost small", onclick: () => { screen = "office"; rerender(); } }, "Office")),
    h("div", { class: "phases", "aria-hidden": "true" }, PHASES.map((_, i) => h("span", { class: i < idx ? "done" : i === idx ? "now" : "" }))),
    h("div", { class: "phase-name" }, PHASE_NAMES[p.phase] ?? ""),
    h("div", { class: "meter", style: { marginTop: "6px" } },
      h("span", null, "Prosecution's case"), h("div", { class: "bar", role: "meter", "aria-valuenow": String(s), "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": "Strength of the prosecution's case" }, h("i", { style: { width: `${s}%` } })), h("b", null, String(s))),
    h("div", { class: "chips" },
      p.phase === "discovery" ? h("span", null, "Time ", h("b", null, `${p.blocksLeft} block${p.blocksLeft === 1 ? "" : "s"}`)) : null,
      h("span", null, "Money ", h("b", null, dollars(career!.money))),
      h("span", null, `${client(c).name.split(" ")[0]} `, h("b", null, attitudeWord(p.attitudes[c.clientId] ?? 0).toLowerCase())),
      (p.credibility ?? 0) < 0 ? h("span", null, "Credibility ", h("b", { style: { color: "var(--blood-hi)" } }, ["shaky", "damaged", "shot"][Math.min(2, -(p.credibility ?? 0) - 1)])) : null));
}

function caseScreen() {
  const p = pr!;
  const body = p.phase === "intake" ? intakeView() : p.phase === "discovery" ? discoveryView() : p.phase === "motions" ? motionsView()
    : p.phase === "plea" ? pleaView() : p.phase === "trial" ? trialView() : verdictView();
  return h("div", null, caseHeader(), body,
    h("nav", { class: "tabs" },
      h("button", { class: "on" }, "Case"),
      h("button", { onclick: openBoard }, "Notes"),
      h("button", { onclick: openDocs }, "Documents")));
}

function next(label: string, phase: CaseProgress["phase"], extra?: () => void) {
  return h("button", { class: "wide", style: { marginTop: "22px" }, onclick: () => { extra?.(); setPhase(pr!, phase); save(); rerender(); window.scrollTo(0, 0); } }, label);
}

function intakeView() {
  const c = cf(), cl = client(c);
  return h("div", { class: "stack" },
    h("div", { class: "paper" }, h("span", { class: "stamp" }, "INTAKE"), h("h3", null, c.charge.name), h("div", { class: "typed" }, c.setting)),
    h("div", { class: "frame clientcard" }, portrait(cl.portraitSeed, cl.name),
      h("div", null, h("h3", null, cl.name), h("div", { class: "meta" }, cl.role),
        h("p", { class: "small", style: { marginTop: "6px" } }, "Your client is waiting in the chair across the desk. What they tell you, and what they don't, shapes everything after."),
        h("button", { class: "small", onclick: () => talk(cl.id, "intake") }, `Talk to ${cl.name.split(" ")[0]}`))),
    next("Start discovery", "discovery"));
}

function discoveryView() {
  const c = cf(), p = pr!;
  const people = knownCharacters(c, p).map((ch) => {
    const cost = ch.interviewCost ?? (ch.id === c.clientId ? 0 : 1);
    return h("div", { class: "item" }, portrait(ch.portraitSeed, ch.name),
      h("div", null, h("b", null, ch.name), h("span", { class: "meta" }, `${ch.role} · ${attitudeWord(p.attitudes[ch.id] ?? 0)}${ch.testifies ? " · prosecution witness" : ""}${ch.hidden ? " · you found them" : ""}`)),
      h("button", { class: "small", disabled: p.blocksLeft < cost, onclick: () => talk(ch.id, "interview") }, cost ? `Talk · ${cost}` : "Talk"));
  });
  const log = (p.investigations ?? []).slice().reverse().map((inv) => h("div", { class: "paper inv" },
    h("div", { class: "ask" }, `“${inv.ask}”`),
    h("div", { class: "typed" }, inv.narration),
    inv.findings.map((id) => { const f = c.facts.find((x) => x.id === id); return f ? h("div", { class: "margin" }, `${f.helpsDefense ? "Finding" : "Finding (hurts your client)"}: ${f.text}`) : null; }),
    inv.contact ? h("div", { class: "margin" }, `New contact: ${c.characters.find((x) => x.id === inv.contact)?.name}. They're in your contacts now.`) : null,
    h("div", { class: "cost" }, inv.blocks || inv.money ? `Cost: ${inv.blocks ? `${inv.blocks} day${inv.blocks === 1 ? "" : "s"}` : ""}${inv.blocks && inv.money ? ", " : ""}${inv.money ? dollars(inv.money) : ""}` : "No time spent")));
  return h("div", null,
    h("div", { class: "paper" }, h("span", { class: "stamp" }, "DISCOVERY"), h("h3", null, "The DA's discovery packet"),
      h("p", { class: "small", style: { margin: 0 } }, "The police report, the evidence list and the prosecution's witnesses. Everything else, you have to dig up."),
      h("button", { class: "ghost small", style: { marginTop: "10px", color: "#5c4826", borderColor: "#8a7244" }, onclick: openDocs }, "Read the packet")),
    h("div", { class: "section-title" }, "Investigate"),
    h("p", { class: "muted small" }, `You have ${p.blocksLeft} day${p.blocksLeft === 1 ? "" : "s"} before trial. Say what you want done, in your own words. Real investigative work costs time; asking for something impossible doesn't.`),
    investigateBox(),
    h("div", { class: "section-title" }, "Your contacts"), people,
    log.length ? h("div", null, h("div", { class: "section-title" }, "Investigation log"), h("div", { class: "stack" }, log)) : null,
    next(p.blocksLeft ? "Close discovery and go to motions" : "Out of time: go to motions", "motions"));
}

function investigateBox() {
  const c = cf(), p = pr!;
  const ta = h("textarea", { rows: "3", placeholder: "What do you want to do?", "aria-label": "What do you want to investigate?" }) as HTMLTextAreaElement;
  const out = h("div");
  const go = h("button", null, "Do it") as HTMLButtonElement;
  go.addEventListener("click", async () => {
    const ask = ta.value.trim();
    if (ask.length < 8) { toast("Say what you want done."); ta.focus(); return; }
    if (p.blocksLeft <= 0) { toast("You're out of time before trial."); return; }
    go.disabled = true; ta.disabled = true;
    out.replaceChildren(h("p", { class: "thinking" }, "Your investigator makes some calls"));
    try {
      const d = await investigate(agent, c, p, career!, ask);
      const r = applyInvestigation(c, p, career!, ask, d);
      if (r.error) { out.replaceChildren(h("p", { class: "muted" }, r.error)); go.disabled = false; ta.disabled = false; return; }
      save();
      if (r.dice) await showDice(r.dice, r.dice.success ? undefined : "It comes to nothing.");
      for (const f of r.found) toast(`New finding: ${f.text}`, 5000);
      if (r.inv.contact) toast(`New contact: ${c.characters.find((x) => x.id === r.inv.contact)?.name}`);
      rerender();
    } catch (e) {
      out.replaceChildren(h("p", { class: "muted" }, agentErrorText(e)));
      go.disabled = false; ta.disabled = false;
    }
  });
  return h("div", { class: "stack" }, ta, h("div", { class: "row" }, h("span", { class: "spacer" }), go), out);
}

// ---------- motions ----------

function motionsView() {
  const c = cf(), p = pr!;
  const filed = p.docs.filter((d) => d.kind === "ruling");
  const max = 3;
  const left = max - filed.length;
  return h("div", { class: "stack" },
    h("p", null, `${c.judge.name} will hear up to ${max} pretrial motions, in your own words. Plain English is fine.`),
    filed.map((d) => h("div", { class: "paper" }, h("span", { class: "stamp" }, d.body.includes("GRANTED") ? "GRANTED" : "DENIED"), h("h3", null, d.title.replace(/^Ruling: /, "")), h("div", { class: "typed" }, d.body))),
    left > 0
      ? h("div", { class: "frame stack" }, h("div", { class: "section-title", style: { margin: 0 } }, `File a motion (${left} left)`),
        composer("Your motion", "File the motion", async (text, out) => {
          out.replaceChildren(h("p", { class: "thinking" }, `The clerk dockets your motion and ${c.judge.name} reads it`));
          const [mc, sc] = await Promise.all([
            classifyMotion(agent, c, p, text),
            evaluate(agent, c, p, "motion", "A defense pretrial motion of the lawyer's own design. Judge whether it asks for a real remedy, gives a sound legal reason (plain words are fine), and is backed by the case notes.", text),
          ]);
          const sc2 = await checkBluffs(sc, "motion");
          const m = motionForClass(c, p, mc);
          const bar = legalBar(c, p, m, mc.bar);
          const dc = motionTarget(p, career!, bar, sc2.score);
          const bonus = motionMods(career!, m).reduce((n, x) => n + x.value, 0);
          const need = Math.max(2, Math.min(20, dc - bonus));
          const canWin = sc2.score >= MIN_WINNING_SCORE;
          const assess = h("div", { class: "frame stack assess" },
            h("div", null, h("div", { class: "phase-name" }, "Docketed as"), h("h3", null, m.name)),
            h("div", { class: "bars" },
              h("div", null, h("div", { class: "lbl" }, "Legal bar"), h("div", { class: "val" }, `${BAR_WORDS[bar]} (${bar}/5)`)),
              h("div", { class: "vs" }, "vs"),
              h("div", null, h("div", { class: "lbl" }, "Your argument"), h("div", { class: "val" }, `${SCORE_WORDS[sc2.score]} (${sc2.score}/5)`))),
            mc.barReason ? h("p", { class: "small muted", style: { margin: 0 } }, mc.barReason) : null,
            h("div", { class: "need" }, canWin ? `You need ${need} or better on the d20` : "Too weak to win: the court won't grant it"));
          out.replaceChildren(assess);
          const go = h("button", { class: "wide" }, "Roll") as HTMLButtonElement;
          out.append(go);
          await new Promise<void>((r) => go.addEventListener("click", () => { go.remove(); r(); }));
          const dice = fileMotion(c, p, career!, m, sc2.score, bar);
          save();
          await showDice(dice);
          const wait = h("p", { class: "thinking" }, "The prosecutor responds");
          out.append(wait);
          const nar = await narrateRuling(agent, c, m, text, dice.success);
          wait.remove();
          const effect = dice.success ? effectText(m) : "No change.";
          addDoc(p, "motion", m.name, `${text}\n\n— Commentary —\n${critiqueText(sc2)}`);
          addDoc(p, "ruling", `Ruling: ${m.name}`, `${c.prosecutor.name}: ${nar.prosecutor}\n\n${c.judge.name}: ${nar.judge}\n\nORDER: ${dice.success ? "GRANTED" : "DENIED"}. ${effect}`);
          save();
          out.append(h("div", { class: "paper" }, h("span", { class: "stamp" }, dice.success ? "GRANTED" : "DENIED"), h("h3", null, "Ruling"),
            h("div", { class: "typed" }, `${c.prosecutor.name}: ${nar.prosecutor}\n\n${c.judge.name}: ${nar.judge}\n\nORDER: ${dice.success ? "GRANTED" : "DENIED"}. ${effect}`)),
            commentaryPanel(sc2, "motion"),
            h("button", { class: "small", onclick: () => rerender() }, "Back to motions"));
        }))
      : h("p", { class: "muted" }, "You've used all your pretrial motions."),
    next("Done with motions: hear the prosecution's offer", "plea"));
}

function effectText(m: { effects: { kind: string; evidenceId?: string; amount?: number }[] }) {
  const c = cf();
  return m.effects.map((e) => e.kind === "suppress" ? `${c.evidence.find((x) => x.id === e.evidenceId)?.name ?? "The evidence"} is suppressed.`
    : e.kind === "reduce_charge" ? `The ${c.charge.name.toLowerCase()} count is dismissed; ${c.lesserCharge?.name.toLowerCase() ?? "the lesser charge"} remains.`
    : e.kind === "jury" ? "The jury will hear it." : e.kind === "strength" ? `The prosecution's case weakens (${e.amount}).` : "").filter(Boolean).join(" ") || "Granted, but it changes little.";
}

// ---------- shared argument composer ----------

function composer(placeholder: string, submitLabel: string, run: (text: string, out: HTMLElement) => Promise<void>) {
  const ta = h("textarea", { placeholder, "aria-label": placeholder }) as HTMLTextAreaElement;
  const out = h("div");
  const btn = h("button", null, submitLabel) as HTMLButtonElement;
  btn.addEventListener("click", async () => {
    const text = ta.value.trim();
    if (text.length < 15) { toast("Say a bit more than that."); ta.focus(); return; }
    btn.disabled = true; ta.disabled = true;
    try { await run(text, out); } catch (e) { out.replaceChildren(h("p", { class: "muted" }, agentErrorText(e))); btn.disabled = false; ta.disabled = false; }
  });
  return h("div", { class: "stack" }, ta, h("div", { class: "row" }, h("button", { class: "ghost small", onclick: openBoard }, "Check notes"), h("span", { class: "spacer" }), btn), out);
}

const SCORE_WORDS = ["", "Nonsense", "Weak", "Adequate", "Strong", "Excellent"];
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`;

type Checked = Score & { challenges?: ClaimCheck[]; original?: number };

/** Let the prosecution try to call out claims that aren't in the record. */
async function checkBluffs(sc: Score, kind: ArgumentKind): Promise<Checked> {
  const c = cf(), p = pr!;
  if (!sc.claims_outside_record?.length || kind === "advice") return sc;
  const r = challengeClaims(c, p, career!, sc.claims_outside_record, sc.score);
  const callOut = kind === "closing" ? `"Objection, Your Honor. Counsel is arguing facts not in evidence." "Sustained. The jury will disregard that."`
    : kind === "cross" ? `"Objection. Assumes facts not in evidence." "Sustained."`
    : kind === "counter" ? `"Nice try. Show me where that's in the file."` : `"The People object: nothing in the record supports that."`;
  for (const x of r.results) {
    if (x.dice) await showDice(x.dice, x.caught ? `${c.prosecutor.name}: ${callOut} Your claim: “${x.claim}”` : `The prosecution lets it pass: “${x.claim}”`);
    else toast(`${c.prosecutor.name}: ${callOut} That contradicts the record: “${x.claim}”`, 5000);
  }
  save();
  return { ...sc, score: r.score, challenges: r.results, original: sc.score };
}

function scoreEffect(sc: Score, kind: ArgumentKind) {
  const mod = SCORE_MOD[sc.score] ?? 0, shift = (sc.score - 3) * 3;
  if ((kind === "motion" || kind === "counter") && sc.score < MIN_WINNING_SCORE) return "Too weak to win, whatever the die says.";
  if (kind === "motion") return `${signed(mod)} to the judge's roll on this motion.`;
  if (kind === "counter") return `${signed(mod)} to your counteroffer roll.`;
  if (kind === "opening") return `Jury mood ${signed(Math.max(-2, Math.min(2, sc.score - 3)))}, and the prosecution's case ${signed(shift)}.${sc.claims_outside_record?.length ? " Anything you promised that your evidence doesn't back up can be thrown back at you in the prosecution's closing." : ""}`;
  if (kind === "cross") return `The prosecution's case ${signed(shift)}.`;
  if (kind === "closing") return `${signed(mod)} to the jury's roll, and the prosecution's case ${signed(shift * 2)} (closings count double).`;
  return "";
}

function critiqueText(sc: Checked) {
  return [`Score ${sc.score}/5 (${SCORE_WORDS[sc.score]}). ${sc.note}`,
    sc.challenges?.length ? `Off the record: ${sc.challenges.map((x) => `"${x.claim}" (${x.caught ? "called out" : "slipped past"})`).join("; ")}` : "",
    sc.strengths.length ? `Worked: ${sc.strengths.join(" ")}` : "",
    sc.weaknesses.length ? `Hurt it: ${sc.weaknesses.join(" ")}` : "",
    sc.law_notes ? `The law: ${sc.law_notes}` : ""].filter(Boolean).join("\n");
}

function commentaryPanel(sc: Checked, kind: ArgumentKind) {
  const check = (ok: boolean, label: string, detail?: string) =>
    h("div", { class: `crit ${ok ? "ok" : "no"}` }, h("span", { class: "mark", "aria-hidden": "true" }, ok ? "✓" : "✗"), h("span", null, label, detail ? h("span", { class: "muted" }, ` · ${detail}`) : null));
  const board = boardItems(cf(), pr!);
  const cited = sc.evidence_cited.map((id) => board.find((b) => b.id === id)?.title ?? id);
  return h("div", { class: "frame coach stack" },
    h("div", { class: "section-title", style: { margin: 0 } }, "Commentary"),
    h("div", { class: "score" },
      h("div", { class: "big" }, `${sc.score}/5`),
      h("div", null, h("div", { class: "phase-name" }, SCORE_WORDS[sc.score] ?? ""), h("p", { class: "small", style: { margin: 0 } }, sc.note))),
    h("div", { class: "effect" }, scoreEffect(sc, kind)),
    h("div", { class: "rubric" },
      check(!!sc.legal_basis, "Sound reasoning", "plain English is fine"),
      check(cited.length > 0, "Backed by your case notes", cited.length ? cited.join(", ") : "nothing from your notes"),
      check(!!sc.relevance, "Relevance"),
      check(!!sc.persuasion, "Persuasion"),
      kind === "opening"
        ? check(!sc.claims_outside_record?.length, "Promised only what you can prove", sc.claims_outside_record?.length ? "see below" : undefined)
        : check(!sc.claims_outside_record?.length, "Stayed on the record", sc.claims_outside_record?.length ? "you went beyond your notes" : undefined)),
    kind === "opening" && sc.claims_outside_record?.length ? h("div", null, h("div", { class: "coach-h bad" }, "Promises the evidence must keep"),
      h("ul", null, sc.claims_outside_record.map((x) => h("li", null, x.claim)))) : null,
    sc.challenges?.length ? h("div", null, h("div", { class: "coach-h bad" }, "Off the record"),
      h("ul", null, sc.challenges.map((x) => h("li", null, `“${x.claim}” — ${x.caught ? (x.contradicts ? "contradicts the record; called out" : "called out by the prosecution") : "slipped past the prosecution"}`))),
      sc.original !== undefined && sc.original !== sc.score ? h("p", { class: "small muted", style: { margin: "4px 0 0" } }, `Caught bluffs cost you: score ${sc.original} → ${sc.score}, and the court trusts you less.`) : null) : null,
    sc.strengths.length ? h("div", null, h("div", { class: "coach-h good" }, "What worked"), h("ul", null, sc.strengths.map((x) => h("li", null, x)))) : null,
    sc.weaknesses.length ? h("div", null, h("div", { class: "coach-h bad" }, "What hurt it"), h("ul", null, sc.weaknesses.map((x) => h("li", null, x)))) : null,
    sc.law_notes ? h("div", { class: "tip" }, h("div", { class: "coach-h" }, "The law here"), h("p", { style: { margin: 0 } }, sc.law_notes)) : null,
    h("details", { class: "small muted" }, h("summary", null, "How scoring works"),
      h("p", { style: { marginTop: "8px" } }, "A neutral scorer reads your argument against your case notes and California law. It checks four things: is your reasoning sound (plain English is fine, no citations needed), is it backed by things in your case notes, does it address the real issue, and is it persuasive for this audience? You can bluff: claims beyond your notes aren't scored down, but the prosecution may call them out, which costs you points and credibility with the court."),
      h("p", null, "1 Nonsense (can't win) · 2 Weak (−5) · 3 Adequate (0) · 4 Strong (+4) · 5 Excellent (+7). The number is added to the d20 roll, so a strong argument usually wins and a weak one usually loses; the die decides close calls.")));
}

// ---------- plea ----------

function pleaView() {
  const c = cf(), p = pr!;
  const idx = pleaTierIndex(c, p);
  const tier = c.pleaTiers[idx];
  const cl = client(c);
  if (p.offerTier !== idx) {
    p.offerTier = idx;
    const d = addDoc(p, "offer", "Plea offer", `${tier.terms}`);
    save();
    speak(agent, `${c.prosecutor.name} (${c.prosecutor.style}) makes a plea offer to the defense lawyer in ${c.title}: "${tier.terms}". The prosecution's case strength is ${caseStrength(c, p)}/100 (higher = more confident). Write what he says, 2-3 sentences, in character. Do not change the terms.`, "", undefined)
      .then((line) => { if (line) { d.body = `${tier.terms}\n\n${c.prosecutor.name}: "${line.replace(/^"|"$/g, "")}"`; save(); if (screen === "case" && pr?.phase === "plea") rerender(); } });
  }
  const offer = [...p.docs].reverse().find((d) => d.kind === "offer")!;
  return h("div", { class: "stack" },
    h("div", { class: "row" }, h("div", { style: { width: "64px" } }, portrait(c.prosecutor.portraitSeed, c.prosecutor.name)), h("div", null, h("b", { class: "sc" }, c.prosecutor.name), h("div", { class: "meta" }, "For the People"))),
    h("div", { class: "paper" }, h("span", { class: "stamp" }, "OFFER"), h("h3", null, "The People's offer"), h("div", { class: "typed" }, offer.body)),
    !p.pleaCountered
      ? h("details", { class: "frame" }, h("summary", { class: "sc", style: { cursor: "pointer", color: "var(--brass)" } }, "Counter the offer (once)"),
        composer("Your counteroffer", "Make the counteroffer", async (text, out) => {
          out.replaceChildren(h("p", { class: "thinking" }, `${c.prosecutor.name} considers it`));
          const sc = await checkBluffs(await evaluate(agent, c, p, "counter", `Counter to the plea offer "${tier.terms}"`, text), "counter");
          addDoc(p, "note", "Your counteroffer", `${text}\n\n— Commentary —\n${critiqueText(sc)}`);
          const dice = counterPlea(c, p, career!, sc.score);
          save();
          await showDice(dice, dice.success ? "The prosecutor sweetens the deal." : "The prosecutor holds firm.");
          out.replaceChildren(commentaryPanel(sc, "counter"));
          out.append(h("button", { class: "small", onclick: () => rerender() }, dice.success ? "See the new offer" : "Back to the offer"));
        }))
      : h("p", { class: "muted small" }, p.offerImproved ? "Your counter moved the prosecutor." : "The prosecutor wouldn't budge on your counter."),
    h("p", { class: "muted" }, `${cl.name} decides, but listens to you. Trust: ${attitudeWord(p.attitudes[cl.id] ?? 0).toLowerCase()}.`),
    h("button", { onclick: () => advise(true) }, `Advise ${cl.name.split(" ")[0]} to take the deal`),
    h("button", { class: "blood", onclick: () => advise(false) }, "Advise going to trial"));
}

async function advise(take: boolean) {
  const c = cf(), p = pr!, cl = client(c);
  if (!take) {
    addDoc(p, "note", "Plea rejected", `On counsel's advice, ${cl.name} rejected the prosecution's offer. The case goes to trial.`);
    p.trialStep = "opening"; setPhase(p, "trial"); save(); rerender(); window.scrollTo(0, 0);
    return;
  }
  const f = clientFollows(c, p, career!);
  if (f.dice) await showDice(f.dice, f.follows ? `${cl.name} agrees.` : `${cl.name} refuses the deal.`);
  if (f.follows) {
    acceptPlea(c, p);
    addDoc(p, "verdict", "Plea entered", `${cl.name} pleads guilty on the following terms: ${p.result!.text}`);
  } else {
    addDoc(p, "note", "Client refused the plea", `${cl.name} refused the prosecution's offer against counsel's advice. The case goes to trial.`);
    p.trialStep = "opening"; setPhase(p, "trial");
  }
  save(); rerender(); window.scrollTo(0, 0);
}

// ---------- trial ----------

function trialView() {
  const c = cf(), p = pr!;
  const step = p.trialStep ?? "opening";
  if (step === "opening") {
    return h("div", { class: "stack" },
      h("p", null, `Courtroom 3, ${c.judge.name} presiding. Twelve tired Los Angeles County jurors in the box. ${c.prosecutor.name} has opened for the prosecution.`),
      h("div", { class: "section-title" }, "Your opening statement"),
      composer("Your opening statement", "Deliver the opening", async (text, out) => {
        out.replaceChildren(h("p", { class: "thinking" }, "The jury listens"));
        // Openings aren't interrupted: claims beyond the notes become promises the evidence must keep.
        const sc = await evaluate(agent, c, p, "opening", "Defense opening statement to the jury: a preview of what the evidence will show", text);
        p.openingPromises = sc.claims_outside_record ?? [];
        scoreOpening(p, sc.score);
        addDoc(p, "note", "Defense opening statement", `${text}\n\n— Commentary —\n${critiqueText(sc)}`);
        p.trialStep = "cross"; save();
        out.replaceChildren(h("p", { class: "muted" }, sc.score >= 4 ? "The jury leans in." : sc.score <= 2 ? "A juror checks the clock." : "The jury takes it in."), commentaryPanel(sc, "opening"),
          h("button", { class: "wide", onclick: () => { rerender(); window.scrollTo(0, 0); } }, "The People call their witnesses"));
      }));
  }
  if (step === "cross") {
    const wits = c.characters.filter((x) => x.testifies);
    return h("div", null,
      h("p", null, "The People call their witnesses. Each one is yours to cross-examine: four questions, then they step down. What comes out on the stand hits the prosecution harder than anything in discovery."),
      h("div", { class: "section-title" }, "prosecution witnesses"),
      wits.map((w) => h("div", { class: "item" }, portrait(w.portraitSeed, w.name),
        h("div", null, h("b", null, w.name), h("span", { class: "meta" }, w.role)),
        h("button", { class: "small", disabled: p.crossDone.includes(w.id), onclick: () => talk(w.id, "cross") }, p.crossDone.includes(w.id) ? "Done" : "Cross-examine"))),
      h("button", { class: "wide", style: { marginTop: "22px" }, onclick: () => { p.trialStep = "closing"; save(); rerender(); window.scrollTo(0, 0); } }, "The defense rests: closing argument"));
  }
  return h("div", { class: "stack" },
    h("p", null, "Last word before the jury retires. This argument counts double."),
    h("div", { class: "section-title" }, "Closing argument"),
    composer("Your closing argument", "Deliver the closing", async (text, out) => {
      out.replaceChildren(h("p", { class: "thinking" }, "The jury listens"));
      const promises = p.openingPromises ?? [];
      const [kept, rawClosing] = await Promise.all([
        promisesKept(agent, c, p, promises.map((x) => x.claim)),
        evaluate(agent, c, p, "closing", "Defense closing argument to the jury: it may only argue from evidence actually admitted", text),
      ]);
      const unkept = promises.filter((_, i) => !kept[i]);
      if (unkept.length) {
        const res = brokenPromises(c, p, career!, unkept);
        for (const x of res) await showDice(x.dice!, x.caught
          ? `${c.prosecutor.name}, in the People's closing: "In opening, counsel told you ${x.claim.replace(/\.$/, "")}. Did you hear one witness say that? Neither did I." The jury notices.`
          : `The prosecutor doesn't press your unkept promise: “${x.claim}”`);
        p.promiseResults = res;
        save();
      }
      const sc = await checkBluffs(rawClosing, "closing");
      scoreClosing(p, sc.score);
      addDoc(p, "note", "Defense closing argument", `${text}\n\n— Commentary —\n${critiqueText(sc)}`);
      p.closingReview = sc;
      save();
      out.replaceChildren(h("p", { class: "thinking" }, "The jury retires to deliberate"));
      await new Promise((r) => setTimeout(r, 1200));
      const { dice, result } = rollVerdict(c, p, career!);
      save();
      await showDice(dice, `The jury returns: ${outcomeLabel(result.outcome).toLowerCase()}.`);
      addDoc(p, "verdict", "Verdict", result.text);
      save(); rerender(); window.scrollTo(0, 0);
    }));
}

// ---------- verdict ----------

function verdictView() {
  const c = cf(), p = pr!, r = p.result!;
  const won = r.outcome === "acquittal" || (r.outcome === "plea" && r.fee >= 0 && (c.pleaTiers[p.offerTier ?? 0]?.rating ?? 0) >= 2) || r.outcome === "lesser";
  const narr = h("div", { class: "margin" });
  const existing = p.docs.find((d) => d.kind === "note" && d.title === "Epilogue");
  if (existing) narr.textContent = existing.body;
  else speak(agent, `Write a 2-3 sentence epilogue for ${c.title}, in second person to the defense lawyer, grounded and a little grim. What happened: ${r.text}. Hidden truth (you may hint, not spell out): ${c.truth.slice(0, 600)}`, "").then((t) => {
    if (t && pr === p) { addDoc(p, "note", "Epilogue", t); narr.textContent = t; save(); }
  });
  return h("div", { class: "stack" },
    h("div", { class: "paper" }, h("span", { class: "stamp inline" }, outcomeLabel(r.outcome).toUpperCase()), h("h3", null, r.outcome === "plea" ? "Plea entered" : "Verdict"), h("div", { class: "typed" }, r.text), narr),
    h("div", { class: "frame" },
      h("div", { class: "row" }, h("span", null, "Outcome bonus"), h("span", { class: "spacer" }), h("b", null, dollars(r.fee))),
      h("div", { class: "row" }, h("span", null, "Reputation"), h("span", { class: "spacer" }), h("b", null, `${r.rep >= 0 ? "+" : ""}${r.rep}`)),
      h("div", { class: "row" }, h("span", null, "Prosecution's case at the end"), h("span", { class: "spacer" }), h("b", null, `${caseStrength(c, p)} (started ${startingStrength(c)})`))),
    p.closingReview ? commentaryPanel(p.closingReview as Checked, "closing") : null,
    h("p", { class: "muted small" }, won ? "Not every win is a walk-out. This one counts." : "Some files close badly. The city doesn't care, and tomorrow there'll be another."),
    h("button", { onclick: () => { closeCase(c, p, career!); save(); pr = null; screen = "office"; rerender(); } }, "Close the file"));
}

// ---------- conversations ----------

function talk(charId: string, context: Conversation["context"]) {
  const c = cf(), p = pr!;
  // Resume an open intake chat instead of starting a new one.
  let conv = context === "intake" ? p.conversations.find((x) => x.characterId === charId && x.context === "intake") : undefined;
  if (!conv) {
    const r = startConversation(c, p, charId, context);
    if (typeof r === "string") { toast(r); return; }
    conv = r;
    save();
  }
  openConversation(conv);
}

/** While a reply streams, close a dangling *action* so it shows in italics instead of a bare asterisk. */
function streamingText(t: string) {
  if ((t.match(/\*/g)?.length ?? 0) % 2 === 0) return t;
  return t.endsWith("*") ? t.slice(0, -1) : `${t}*`;
}

function lineEl(c: CaseFile, l: Line): HTMLElement {
  const sp = l.speaker;
  if (sp.kind === "player") return h("div", { class: "line player" }, h("div", { class: "who" }, career!.name), h("div", { class: "txt" }, l.text));
  if (sp.kind === "character") { const ch = c.characters.find((x) => x.id === sp.id); return h("div", { class: "line" }, h("div", { class: "who" }, ch?.name ?? "?"), h("div", { class: "txt" }, richText(l.text))); }
  if (sp.kind === "voice") return h("div", { class: "line voice", style: { color: SKILL_INFO[sp.skill].color } }, h("div", { class: "who" }, SKILL_INFO[sp.skill].name), h("div", { class: "txt" }, l.text));
  const cls = l.text.startsWith("New finding") || l.text.startsWith("On the record") ? "good" : l.text.startsWith("Hurts your client") ? "bad" : "";
  return h("div", { class: `line system ${cls}` }, l.text);
}

function openConversation(conv: Conversation) {
  const c = cf(), p = pr!;
  const ch = c.characters.find((x) => x.id === conv.characterId)!;
  const inCourt = conv.context === "cross";
  const host = document.getElementById("overlay")!;
  const lines = h("div", { class: "lines", "aria-live": "polite" });
  const quick = h("div", { class: "quick" });
  const ta = h("textarea", { rows: "2", placeholder: inCourt ? "Your question" : `Say something to ${ch.name.split(" ")[0]}`, "aria-label": "Your line" }) as HTMLTextAreaElement;
  const send = h("button", { class: "small" }, inCourt ? "Ask" : "Say it") as HTMLButtonElement;
  const qLeft = h("span", { class: "muted small" });
  const att = h("span", { class: "meta" });
  const updateHead = () => {
    att.textContent = `${ch.role} · ${attitudeWord(p.attitudes[ch.id] ?? 0)}`;
    qLeft.textContent = inCourt ? `${conv.questionsLeft} question${conv.questionsLeft === 1 ? "" : "s"} left` : "";
  };
  updateHead();
  const scroll = () => { lines.scrollTop = lines.scrollHeight; };
  const sys = (text: string) => { addLine(conv, { kind: "system" }, text); lines.append(lineEl(c, conv.lines[conv.lines.length - 1])); scroll(); };

  if (!conv.lines.length) {
    sys(inCourt ? `${ch.name} takes the stand. ${c.judge.name}: "Your witness, counsel."`
      : conv.context === "intake" ? `${ch.name} sits across your desk, coat still wet from the rain.` : `You find ${ch.name}. They don't look thrilled to see you.`);
  } else conv.lines.forEach((l) => lines.append(lineEl(c, l)));

  let busy = false;
  let playerTurns = conv.lines.filter((l) => l.speaker.kind === "player").length;
  const close = async () => {
    if (busy) return;
    host.innerHTML = "";
    if (inCourt && !p.crossDone.includes(ch.id)) {
      p.crossDone.push(ch.id);
      const asked = conv.lines.filter((l) => l.speaker.kind === "player" || l.speaker.kind === "character")
        .map((l) => `${l.speaker.kind === "player" ? "DEFENSE" : "WITNESS"}: ${l.text}`).join("\n");
      if (asked) {
        toast("The jury takes in the cross-examination...", 6000);
        const sc = await checkBluffs(await evaluate(agent, c, p, "cross", `Cross-examination of prosecution witness ${ch.name}. Score how well the questions exposed weaknesses, contradictions or bias.`, asked), "cross");
        scoreCross(p, sc.score);
        addDoc(p, "note", `Cross-examination of ${ch.name}`, `${asked}\n\n— Commentary —\n${critiqueText(sc)}`);
        save(); rerender();
        sheet(h("h2", null, `Your cross of ${ch.name}`), commentaryPanel(sc, "cross"));
        return;
      }
    }
    save(); rerender();
  };

  const say = async (textIn?: string) => {
    const text = (textIn ?? ta.value).trim();
    if (!text || busy) return;
    if (inCourt && (conv.questionsLeft ?? 0) <= 0) return;
    busy = true; send.disabled = true; ta.value = ""; quick.replaceChildren();
    lines.append(lineEl(c, { speaker: { kind: "player" }, text, at: Date.now() }));
    const replyTxt = h("div", { class: "txt typing" });
    const reply = h("div", { class: "line" }, h("div", { class: "who" }, ch.name), replyTxt);
    lines.append(reply); scroll();
    // Findings and record notes land after the reply, in the order they happened: the character
    // says it first, then the note appears. Dice rolls show before the reply, as they decide it.
    const after: string[] = [];
    const flushAfter = () => {
      for (const t of after.splice(0)) { addLine(conv, { kind: "system" }, t); lines.append(lineEl(c, conv.lines[conv.lines.length - 1])); }
      scroll();
    };
    try {
      await characterTurn(agent, c, p, career!, conv, text,
        (t) => { replyTxt.replaceChildren(richText(streamingText(cleanReply(t)))); scroll(); },
        (e) => {
          if (e.kind === "fact" && e.isNew) {
            if (e.dice) reply.before(diceLine(e.dice));
            after.push(`${e.fact.helpsDefense ? "New finding" : "Hurts your client"}: ${e.fact.text}`);
          } else if (e.kind === "refused" && e.dice) reply.before(diceLine(e.dice));
          else if (e.kind === "attitude") { updateHead(); }
          else if (e.kind === "statement") after.push(`On the record: ${e.text}`);
          else if (e.kind === "choices") quick.replaceChildren(...e.options.map((o) => h("button", { class: "ghost small", onclick: () => say(o) }, o)));
        });
      const last = conv.lines.filter((l) => l.speaker.kind === "character").pop();
      replyTxt.classList.remove("typing");
      if (last) replyTxt.replaceChildren(richText(last.text));
      flushAfter();
      playerTurns++;
      save();
      maybeVoice(conv, lines);
    } catch (e) {
      reply.remove();
      conv.lines.pop(); // drop the unanswered player line so the transcript stays honest
      flushAfter(); // a fact the engine already revealed stays revealed
      if (inCourt && conv.questionsLeft !== undefined) conv.questionsLeft++;
      sys(agentErrorText(e));
      ta.value = text;
    }
    busy = false; send.disabled = false; updateHead(); scroll();
    if (inCourt && (conv.questionsLeft ?? 0) <= 0) {
      sys(`"No further questions, Your Honor." ${ch.name} steps down.`);
      ta.disabled = true; send.disabled = true;
      leave.textContent = "Back to court";
    }
  };
  send.addEventListener("click", () => say());
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); say(); } });

  const showBtn = h("button", { class: "ghost small", onclick: () => pickEvidence((item) => {
    showToCharacter(p, ch.id, item.id);
    say(`*shows ${ch.name.split(" ")[0]} the ${item.title.toLowerCase()}: ${item.text}*`);
  }) }, "Show evidence");
  const leave = h("button", { class: "ghost small", onclick: close }, inCourt ? "Step down" : "Leave");

  host.innerHTML = "";
  host.appendChild(h("div", { class: "convo", role: "dialog", "aria-label": `Talking to ${ch.name}` },
    h("div", { class: "convo-head" }, portrait(ch.portraitSeed, ch.name), h("div", null, h("b", null, ch.name), att, h("div", null, qLeft)), leave),
    lines,
    h("div", { class: "composer" }, quick, ta, h("div", { class: "row" }, showBtn, h("span", { class: "spacer" }), send))));
  scroll();
  if (inCourt && (conv.questionsLeft ?? 0) <= 0) { ta.disabled = true; send.disabled = true; }
  void playerTurns;
}

let voiceTurn = 0;
async function maybeVoice(conv: Conversation, lines: HTMLElement) {
  if (++voiceTurn % 2) return;
  const s = career!.skills;
  const pool = SKILLS.flatMap((k) => Array(s[k] + 1).fill(k)) as Skill[];
  const skill = pool[Math.floor(Math.random() * pool.length)];
  if (1 + Math.floor(Math.random() * 20) + s[skill] * 2 < 14) return;
  const txt = await innerVoice(agent, career!, skill, conv.lines, cf());
  if (!txt) return;
  addLine(conv, { kind: "voice", skill }, txt.replace(new RegExp(`^${SKILL_INFO[skill].name}:\\s*`, "i"), ""));
  lines.append(lineEl(cf(), conv.lines[conv.lines.length - 1]));
  lines.scrollTop = lines.scrollHeight;
  save();
}

// ---------- sheets: board, documents, evidence picker ----------

function sheet(...kids: (Node | string | null | Node[])[]) {
  const bg = h("div", { class: "sheet-bg", role: "dialog" });
  const close = () => bg.remove();
  bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
  bg.append(h("div", { class: "sheet" }, h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "spacer" }), h("button", { class: "ghost small", onclick: close }, "Close")), ...kids.flat()));
  document.body.append(bg);
  return close;
}

function openBoard() {
  if (!pr) return;
  const c = cf(), p = pr;
  const items = boardItems(c, p);
  sheet(h("h2", null, "Case notes"),
    h("p", { class: "muted small" }, "Your working file: everything you can back up in court. The prosecution's evidence (the red bars show how much each piece hurts you), what you've dug up, and what witnesses told you on the record."),
    h("p", { class: "muted small" }, "These are what you can back up. Mention them in plain words when you argue; nobody brings them up for you. You can claim things that aren't here (bluff), but the prosecution may call you on it, and every bluff they catch costs you points and credibility with the court. Your client's private admissions are privileged: the other side doesn't know them unless you say them."),
    h("div", { class: "section-title" }, "prosecution's evidence"),
    items.filter((i) => i.kind === "evidence").map((i) => h("div", { class: `boarditem ${i.suppressed ? "out" : ""}` },
      h("div", { class: "row" }, h("b", { class: "spacer" }, i.title), i.suppressed ? h("span", { class: "tag good" }, "Suppressed") : i.weight < i.base ? h("span", { class: "tag good" }, "Weakened") : null),
      h("div", { class: "txt small" }, i.text), h("div", { class: "w" }, h("i", { style: { width: `${(evidenceWeight(c, p, i.id) / 25) * 100}%` } })))),
    (p.statements ?? []).length ? h("div", null, h("div", { class: "section-title" }, "Witness statements"),
      h("p", { class: "muted small" }, "What people told you on the record. It's testimony: you can cite it, and the other side can challenge it."),
      items.filter((i) => i.kind === "statement").map((i) => h("div", { class: "boarditem" }, h("b", null, i.title), h("div", { class: "txt small" }, `“${i.text}”`)))) : null,
    h("div", { class: "section-title" }, "Your findings"),
    p.foundFacts.length ? items.filter((i) => i.kind === "fact").map((i) => h("div", { class: "boarditem" },
      h("div", { class: "row" }, h("b", { class: "spacer" }, i.title), h("span", { class: `tag ${i.title.includes("hurts") ? "bad" : "good"}` }, i.title.includes("hurts") ? "Bad for you" : "Helps")),
      h("div", { class: "txt small" }, i.text))) : h("p", { class: "muted small" }, "Nothing yet. Talk to people and follow leads."));
}

function openDocs() {
  if (!pr) return;
  const docs = pr.docs.slice().reverse();
  const list = h("div");
  const all = () => list.replaceChildren(...docs.map((d) => h("div", { class: "item nopic" },
    h("div", null, h("b", null, d.title), h("span", { class: "meta" }, d.kind)),
    h("button", { class: "ghost small", onclick: () => list.replaceChildren(
      h("button", { class: "ghost small", onclick: all }, "All documents"),
      h("div", { class: "paper", style: { marginTop: "12px" } }, h("h3", null, d.title), h("div", { class: "typed" }, d.body))) }, "Read"))));
  all();
  sheet(h("h2", null, "Documents"), list);
}

function pickEvidence(onPick: (item: { id: string; title: string; text: string }) => void) {
  const items = boardItems(cf(), pr!).filter((i) => !i.suppressed);
  let close = () => {};
  close = sheet(h("h2", null, "Show them something"),
    items.map((i) => h("div", { class: "boarditem" }, h("div", { class: "row" }, h("b", { class: "spacer" }, i.title),
      h("button", { class: "small", onclick: () => { close(); onPick(i); } }, "Show")), h("div", { class: "txt small" }, i.text))));
}

// ---------- boot ----------

async function loadSave() {
  career = null; pr = null;
  try {
    career = await store.get<Career>("career");
    if (career) {
      for (const id of [...career.board, ...(career.activeCaseId ? [career.activeCaseId] : [])]) {
        if (cases[id]) continue;
        const c = await store.get<CaseFile>(`case-${id}`);
        if (c && !validateCase(c).length) cases[id] = c;
      }
      career.board = career.board.filter((id) => cases[id]);
      if (career.activeCaseId && cases[career.activeCaseId]) pr = await store.get<CaseProgress>(`progress-${career.activeCaseId}`);
      if (career.activeCaseId && !pr) career.activeCaseId = undefined;
    }
  } catch { career = null; }
}

async function boot() {
  startRain(document.getElementById("rain") as HTMLCanvasElement);
  health = await serverHealth();
  if (health?.auth && !(accessCode() && (await accessOk()))) {
    show(accessScreen(() => boot()));
    return;
  }
  [agent, store] = await Promise.all([getAgent(health), openStore(health)]);
  await loadSave();
  rerender();
}

boot();
