import "./ui/style.css";
import vanceJson from "../content/cases/vance.json";
import {
  acceptPlea, addDoc, addLine, boardItems, caseStrength, clientFollows, closeCase, counterPlea,
  evidenceWeight, fileMotion, followLead, motionDC, motionSupported, newCareer, newProgress,
  pleaTierIndex, rollVerdict, scoreClosing, scoreCross, scoreOpening, setPhase,
  showToCharacter, startConversation, startingStrength, takeCase,
} from "./engine/game";
import { BACKSTORIES, ruleById, SKILL_INFO } from "./engine/rules";
import { PHASES, SKILLS, type BackstoryId, type Career, type CaseFile, type CaseProgress, type Conversation, type Line, type Skill } from "./engine/types";
import { validateCase } from "./engine/validate";
import { AgentError, getAgent, type Agent } from "./harness/agent";
import { characterTurn, cleanReply, evaluate, generateCase, innerVoice, narrateRuling, speak, type ArgumentKind, type Score } from "./harness/director";
import { openStore, type Store } from "./store/store";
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
  const status = agent.mode === "claude"
    ? h("div", { class: "status" }, "Characters are played by ", h("b", null, "Claude"), " on your account. Saves: ", h("b", null, store.kind === "db" ? "synced" : "this browser"), ".")
    : h("div", { class: "status" }, "Claude isn't available here, so characters are placeholders. Open this page in Claude to play for real.");
  return h("div", { class: "title-screen" },
    h("div", { class: "logo" }, "Mens Rea", h("small", null, "A Los Angeles legal drama")),
    h("p", { class: "intro" }, "Fog off the harbor, a stack of files on the desk, and a county that has already decided your clients are guilty. Find out what they meant to do."),
    h("div", { class: "stack", style: { maxWidth: "320px", margin: "0 auto", width: "100%" } },
      career ? h("button", { onclick: () => { screen = career!.activeCaseId && pr ? "case" : "office"; rerender(); } }, `Continue as ${career.name}`) : null,
      h("button", { class: career ? "ghost" : "", onclick: () => { screen = "create"; rerender(); } }, career ? "Start a new career" : "Begin")),
    status);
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
      h("span", null, `${client(c).name.split(" ")[0]} `, h("b", null, attitudeWord(p.attitudes[c.clientId] ?? 0).toLowerCase()))));
}

function caseScreen() {
  const p = pr!;
  const body = p.phase === "intake" ? intakeView() : p.phase === "discovery" ? discoveryView() : p.phase === "motions" ? motionsView()
    : p.phase === "plea" ? pleaView() : p.phase === "trial" ? trialView() : verdictView();
  return h("div", null, caseHeader(), body,
    h("nav", { class: "tabs" },
      h("button", { class: "on" }, "Case"),
      h("button", { onclick: openBoard }, "Board"),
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
  const people = c.characters.map((ch) => {
    const cost = ch.interviewCost ?? (ch.id === c.clientId ? 0 : 1);
    return h("div", { class: "item" }, portrait(ch.portraitSeed, ch.name),
      h("div", null, h("b", null, ch.name), h("span", { class: "meta" }, `${ch.role} · ${attitudeWord(p.attitudes[ch.id] ?? 0)}${ch.testifies ? " · prosecution witness" : ""}`)),
      h("button", { class: "small", disabled: p.blocksLeft < cost, onclick: () => talk(ch.id, "interview") }, cost ? `Talk · ${cost}` : "Talk"));
  });
  const leads = c.leads.map((l) => {
    const done = p.leadsDone.includes(l.id);
    return h("div", { class: "item nopic" },
      h("div", null, h("b", null, l.label), h("span", { class: "meta" }, done ? "Done" : `${l.blocks} block${l.blocks === 1 ? "" : "s"}${l.money ? ` · ${dollars(l.money)}` : ""}`)),
      h("button", { class: "small", disabled: done || p.blocksLeft < l.blocks || career!.money < l.money, onclick: () => doLead(l.id) }, done ? "Done" : "Follow"));
  });
  return h("div", null,
    h("p", { class: "muted" }, "Every conversation and lead costs time before trial. Findings go on your board and weaken the prosecution's evidence."),
    h("div", { class: "section-title" }, "People"), people,
    h("div", { class: "section-title" }, "Leads"), leads,
    next(p.blocksLeft ? "Close discovery and file motions" : "Out of time: file motions", "motions"));
}

async function doLead(id: string) {
  const r = followLead(cf(), pr!, career!, id);
  if (!r.ok) { toast(r.message); return; }
  save();
  if (r.dice) await showDice(r.dice, r.dice.success ? undefined : r.message);
  for (const f of r.found) toast(`New finding: ${f.text}`, 5000);
  if (!r.found.length && !r.dice) toast(r.message);
  rerender();
}

// ---------- motions ----------

let openMotion: string | null = null;

function motionsView() {
  const c = cf(), p = pr!;
  const cards = c.motions.map((m) => {
    const filed = p.motionsFiled.includes(m.id);
    const ruling = filed ? [...p.docs].reverse().find((d) => d.kind === "ruling" && d.title.endsWith(m.name)) : null;
    const supported = motionSupported(c, p, m.id);
    const rule = ruleById(m.rule);
    return h("div", { class: "frame stack" },
      h("h3", null, m.name),
      h("p", { class: "small" }, m.summary),
      h("div", { class: "meta" }, `${rule && rule.title.includes(m.rule) ? "" : `${m.rule} · `}${rule?.title ?? ""}: ${rule?.text ?? ""}`),
      h("div", { class: "row" },
        h("span", { class: `tag ${supported ? "good" : "bad"}` }, supported ? "Your board supports this" : "Nothing on your board supports this yet"),
        h("span", { class: "tag brass" }, `Difficulty ${motionDC(c, p, career!, m.id)}`)),
      ruling ? h("div", { class: "paper" }, h("span", { class: "stamp" }, ruling.body.includes("GRANTED") ? "GRANTED" : "DENIED"), h("div", { class: "typed" }, ruling.body)) : null,
      !filed && openMotion === m.id
        ? composer("Argue it to the judge. Cite the rule and point to what's on your board.", "Submit the motion", async (text, out) => {
          out.replaceChildren(h("p", { class: "thinking" }, `${c.judge.name} reads your motion`));
          const sc = await evaluate(agent, c, p, "motion", `${m.name}: ${m.summary} (rule ${m.rule})`, text);
          out.replaceChildren(scorePanel(sc, "motion"));
          const dice = fileMotion(c, p, career!, m.id, sc.score);
          save();
          await showDice(dice, sc.note);
          const wait = h("p", { class: "thinking" }, "The prosecutor responds");
          out.append(wait);
          const nar = await narrateRuling(agent, c, m, text, dice.success);
          wait.remove();
          addDoc(p, "motion", m.name, `${text}\n\n— Coach's notes —\n${critiqueText(sc)}`);
          addDoc(p, "ruling", `Ruling: ${m.name}`, `${c.prosecutor.name}: ${nar.prosecutor}\n\n${c.judge.name}: ${nar.judge}\n\nORDER: ${dice.success ? "GRANTED" : "DENIED"}`);
          openMotion = null;
          save();
          out.prepend(h("p", { class: "muted small" }, `Ruling entered: ${dice.success ? "granted" : "denied"}. Your coach's notes are below and saved in Documents.`));
          out.append(h("button", { class: "small", onclick: () => rerender() }, "Back to motions"));
        })
        : !filed ? h("button", { class: "small", onclick: () => { openMotion = m.id; rerender(); } }, "Argue this motion") : null);
  });
  return h("div", { class: "stack" },
    h("p", { class: "muted" }, "Each motion is argued once. The judge rules on a d20 roll: your Precedent, the strength of your argument, and whether your board backs you up."),
    ...cards,
    next("Done with motions: hear the prosecution's offer", "plea", () => { openMotion = null; }));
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
  return h("div", { class: "stack" }, ta, h("div", { class: "row" }, h("button", { class: "ghost small", onclick: openBoard }, "Check board"), h("span", { class: "spacer" }), btn), out);
}

const SCORE_WORDS = ["", "Harmful", "Weak", "Adequate", "Strong", "Excellent"];
const SCORE_MODS: Record<number, number> = { 1: -3, 2: -1, 3: 0, 4: 2, 5: 4 };
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`;

function scoreEffect(sc: Score, kind: ArgumentKind) {
  const mod = SCORE_MODS[sc.score] ?? 0, shift = (sc.score - 3) * 3;
  if (kind === "motion") return `${signed(mod)} to the judge's roll on this motion.`;
  if (kind === "counter") return `${signed(mod)} to your counteroffer roll.`;
  if (kind === "opening") return `Jury mood ${signed(Math.max(-2, Math.min(2, sc.score - 3)))}, and the prosecution's case ${signed(shift)}.`;
  if (kind === "cross") return `The prosecution's case ${signed(shift)}.`;
  if (kind === "closing") return `${signed(mod)} to the jury's roll, and the prosecution's case ${signed(shift * 2)} (closings count double).`;
  return "";
}

function critiqueText(sc: Score) {
  return [`Score ${sc.score}/5 (${SCORE_WORDS[sc.score]}). ${sc.note}`,
    sc.strengths.length ? `Worked: ${sc.strengths.join(" ")}` : "",
    sc.weaknesses.length ? `Hurt it: ${sc.weaknesses.join(" ")}` : "",
    sc.tip ? `Tip: ${sc.tip}` : ""].filter(Boolean).join("\n");
}

function scorePanel(sc: Score, kind: ArgumentKind) {
  const check = (ok: boolean, label: string, detail?: string) =>
    h("div", { class: `crit ${ok ? "ok" : "no"}` }, h("span", { class: "mark", "aria-hidden": "true" }, ok ? "✓" : "✗"), h("span", null, label, detail ? h("span", { class: "muted" }, ` · ${detail}`) : null));
  const board = boardItems(cf(), pr!);
  const cited = sc.evidence_cited.map((id) => board.find((b) => b.id === id)?.title ?? id);
  return h("div", { class: "frame coach stack" },
    h("div", { class: "score" },
      h("div", { class: "big" }, `${sc.score}/5`),
      h("div", null, h("div", { class: "phase-name" }, SCORE_WORDS[sc.score] ?? ""), h("p", { class: "small", style: { margin: 0 } }, sc.note))),
    h("div", { class: "effect" }, scoreEffect(sc, kind)),
    h("div", { class: "rubric" },
      check(!!sc.legal_basis, "Legal basis", kind === "opening" || kind === "closing" || kind === "cross" ? "juries need less law" : "cite the rule"),
      check(cited.length > 0, "Evidence from your board", cited.length ? cited.join(", ") : "none cited"),
      check(!!sc.relevance, "Relevance"),
      check(!!sc.persuasion, "Persuasion"),
      check(!sc.unsupported_claims.length, "No unsupported claims", sc.unsupported_claims.length ? sc.unsupported_claims.join("; ") : undefined)),
    sc.strengths.length ? h("div", null, h("div", { class: "coach-h good" }, "What worked"), h("ul", null, sc.strengths.map((x) => h("li", null, x)))) : null,
    sc.weaknesses.length ? h("div", null, h("div", { class: "coach-h bad" }, "What hurt it"), h("ul", null, sc.weaknesses.map((x) => h("li", null, x)))) : null,
    sc.tip ? h("div", { class: "tip" }, h("div", { class: "coach-h" }, "Coach's tip"), h("p", { style: { margin: 0 } }, sc.tip)) : null,
    sc.stronger_version ? h("details", null, h("summary", null, "Hear a stronger version"), h("p", { class: "stronger" }, sc.stronger_version)) : null,
    h("details", { class: "small muted" }, h("summary", null, "How scoring works"),
      h("p", { style: { marginTop: "8px" } }, "A neutral scorer reads your argument against the case board and California law (simplified). It checks four things: did you cite the law, point to evidence you actually have, address the real issue, and say it persuasively for this audience? Claims your board doesn't back up count against you."),
      h("p", null, "1 Harmful (−3) · 2 Weak (−1) · 3 Adequate (0) · 4 Strong (+2) · 5 Excellent (+4). The number in brackets is added to the dice roll that follows.")));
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
        composer("Tell the prosecutor why this deal is too steep. Point to the weak spots in their case.", "Make the counteroffer", async (text, out) => {
          out.replaceChildren(h("p", { class: "thinking" }, `${c.prosecutor.name} considers it`));
          const sc = await evaluate(agent, c, p, "counter", `Counter to the plea offer "${tier.terms}"`, text);
          out.replaceChildren(scorePanel(sc, "counter"));
          addDoc(p, "note", "Your counteroffer", `${text}\n\n— Coach's notes —\n${critiqueText(sc)}`);
          const dice = counterPlea(c, p, career!, sc.score);
          save();
          await showDice(dice, dice.success ? "The prosecutor sweetens the deal." : "The prosecutor holds firm.");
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
      composer("Tell the jury the story they'll hear. Juries want a story, not citations.", "Deliver the opening", async (text, out) => {
        out.replaceChildren(h("p", { class: "thinking" }, "The jury listens"));
        const sc = await evaluate(agent, c, p, "opening", "Defense opening statement to the jury", text);
        scoreOpening(p, sc.score);
        addDoc(p, "note", "Defense opening statement", `${text}\n\n— Coach's notes —\n${critiqueText(sc)}`);
        p.trialStep = "cross"; save();
        out.replaceChildren(h("p", { class: "muted" }, sc.score >= 4 ? "The jury leans in." : sc.score <= 2 ? "A juror checks the clock." : "The jury takes it in."), scorePanel(sc, "opening"),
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
    composer("Bring it home. Remind them of reasonable doubt and what came out in court.", "Deliver the closing", async (text, out) => {
      out.replaceChildren(h("p", { class: "thinking" }, "The jury listens"));
      const sc = await evaluate(agent, c, p, "closing", "Defense closing argument to the jury", text);
      scoreClosing(p, sc.score);
      addDoc(p, "note", "Defense closing argument", `${text}\n\n— Coach's notes —\n${critiqueText(sc)}`);
      save();
      const go = h("button", { class: "wide blood" }, "The jury retires") as HTMLButtonElement;
      out.replaceChildren(scorePanel(sc, "closing"), go);
      await new Promise<void>((r) => go.addEventListener("click", () => { go.disabled = true; r(); }));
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
      h("div", { class: "row" }, h("span", null, "prosecution's case at the end"), h("span", { class: "spacer" }), h("b", null, `${caseStrength(c, p)} (started ${startingStrength(c)})`))),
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

function lineEl(c: CaseFile, l: Line): HTMLElement {
  const sp = l.speaker;
  if (sp.kind === "player") return h("div", { class: "line player" }, h("div", { class: "who" }, career!.name), h("div", { class: "txt" }, l.text));
  if (sp.kind === "character") { const ch = c.characters.find((x) => x.id === sp.id); return h("div", { class: "line" }, h("div", { class: "who" }, ch?.name ?? "?"), h("div", { class: "txt" }, richText(l.text))); }
  if (sp.kind === "voice") return h("div", { class: "line voice", style: { color: SKILL_INFO[sp.skill].color } }, h("div", { class: "who" }, SKILL_INFO[sp.skill].name), h("div", { class: "txt" }, l.text));
  const cls = l.text.startsWith("New finding") ? "good" : l.text.startsWith("Hurts your client") ? "bad" : "";
  return h("div", { class: `line system ${cls}` }, l.text);
}

function openConversation(conv: Conversation) {
  const c = cf(), p = pr!;
  const ch = c.characters.find((x) => x.id === conv.characterId)!;
  const inCourt = conv.context === "cross";
  const host = document.getElementById("overlay")!;
  const lines = h("div", { class: "lines", "aria-live": "polite" });
  const quick = h("div", { class: "quick" });
  const ta = h("textarea", { rows: "2", placeholder: inCourt ? "Ask your question (leading questions are fine on cross)" : `Say something to ${ch.name.split(" ")[0]}`, "aria-label": "Your line" }) as HTMLTextAreaElement;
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
        toast("Your coach is reviewing the cross-examination...", 6000);
        const sc = await evaluate(agent, c, p, "cross", `Cross-examination of prosecution witness ${ch.name}. Score how well the questions exposed weaknesses, contradictions or bias.`, asked);
        scoreCross(p, sc.score);
        addDoc(p, "note", `Cross-examination of ${ch.name}`, `${asked}\n\n— Coach's notes —\n${critiqueText(sc)}`);
        save(); rerender();
        sheet(h("h2", null, `Your cross of ${ch.name}`), scorePanel(sc, "cross"));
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
    try {
      await characterTurn(agent, c, p, career!, conv, text,
        (t) => { replyTxt.replaceChildren(richText(cleanReply(t))); scroll(); },
        (e) => {
          if (e.kind === "fact" && e.isNew) {
            if (e.dice) reply.before(diceLine(e.dice));
            addLine(conv, { kind: "system" }, `${e.fact.helpsDefense ? "New finding" : "Hurts your client"}: ${e.fact.text}`);
            reply.after(lineEl(c, conv.lines[conv.lines.length - 1]));
          } else if (e.kind === "refused" && e.dice) reply.before(diceLine(e.dice));
          else if (e.kind === "attitude") { updateHead(); }
          else if (e.kind === "choices") quick.replaceChildren(...e.options.map((o) => h("button", { class: "ghost small", onclick: () => say(o) }, o)));
        });
      const last = conv.lines.filter((l) => l.speaker.kind === "character").pop();
      replyTxt.classList.remove("typing");
      if (last) replyTxt.replaceChildren(richText(last.text));
      // Findings are appended to conv.lines before the reply line is; move the reply's stored line after them is cosmetic only.
      playerTurns++;
      save();
      maybeVoice(conv, lines);
    } catch (e) {
      reply.remove();
      conv.lines.pop(); // drop the unanswered player line so the transcript stays honest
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
  sheet(h("h2", null, "Case board"),
    h("p", { class: "muted small" }, "The prosecution's evidence, weighted by how much it hurts you, plus what you've found. Only what's here counts in your arguments."),
    h("div", { class: "section-title" }, "prosecution's evidence"),
    items.filter((i) => i.kind === "evidence").map((i) => h("div", { class: `boarditem ${i.suppressed ? "out" : ""}` },
      h("div", { class: "row" }, h("b", { class: "spacer" }, i.title), i.suppressed ? h("span", { class: "tag good" }, "Suppressed") : i.weight < i.base ? h("span", { class: "tag good" }, "Weakened") : null),
      h("div", { class: "txt small" }, i.text), h("div", { class: "w" }, h("i", { style: { width: `${(evidenceWeight(c, p, i.id) / 25) * 100}%` } })))),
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

async function boot() {
  startRain(document.getElementById("rain") as HTMLCanvasElement);
  [agent, store] = await Promise.all([getAgent(), openStore()]);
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
  rerender();
}

boot();
