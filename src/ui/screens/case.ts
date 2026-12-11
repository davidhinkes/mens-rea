// The case screen frame (header, tabs) and the intake and discovery phases.
import { addDoc, applyInvestigation, canRequestRelease, recordsBody, releasedRecords, releasedTitle, caseStrength, knownCharacters, releaseRecords, sealedLeads, setPhase } from "../../engine/game";
import { PHASES, type CaseProgress } from "../../engine/types";
import { evaluate, investigate } from "../../harness/director";
import { MIN_WINNING_SCORE } from "../../engine/rules";
import { type Lead, type Review } from "../../engine/types";
import { composer, commentaryPanel, critiqueText } from "../argue";
import { h, portrait, showDice, toast } from "../kit";
import { rerender, go, agent, career, pr, cf, client, attitudeWord, dollars, agentErrorText } from "../state";
import { save } from "../flow";
import { motionsView } from "./motions";
import { pleaView } from "./plea";
import { trialView, verdictView } from "./trial";
import { talk } from "../conversation";
import { openBoard, openDocs } from "../sheets";

export const PHASE_NAMES: Record<string, string> = { intake: "Intake", discovery: "Discovery", motions: "Pretrial motions", plea: "Plea bargaining", trial: "Trial", verdict: "Verdict" };

export function caseHeader() {
  const c = cf(), p = pr!;
  const s = caseStrength(c, p);
  const idx = PHASES.indexOf(p.phase as never);
  return h("div", { class: "casehead" },
    h("div", { class: "row" }, h("h2", { class: "spacer" }, c.title), h("button", { class: "ghost small", onclick: () => { go("office"); } }, "Office")),
    h("div", { class: "phases", "aria-hidden": "true" }, PHASES.map((_, i) => h("span", { class: i < idx ? "done" : i === idx ? "now" : "" }))),
    h("div", { class: "phase-name" }, PHASE_NAMES[p.phase] ?? ""),
    h("div", { class: "meter", style: { marginTop: "6px" } },
      h("span", null, "Prosecution's case"), h("div", { class: "bar", role: "meter", "aria-valuenow": String(s), "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": "Strength of the prosecution's case" }, h("i", { style: { width: `${s}%` } })), h("b", null, String(s))),
    h("div", { class: "chips" },
      h("span", null, "Money ", h("b", null, dollars(career!.money))),
      h("span", null, `${client(c).name.split(" ")[0]} `, h("b", null, attitudeWord(p.attitudes[c.clientId] ?? 0).toLowerCase())),
      (p.credibility ?? 0) < 0 ? h("span", null, "Credibility ", h("b", { style: { color: "var(--blood-hi)" } }, ["shaky", "damaged", "shot"][Math.min(2, -(p.credibility ?? 0) - 1)])) : null));
}

/** Redraw the header in place, after an effect lands mid-screen (L44): the meter must never lag a ruling. */
export function refreshHeader() {
  document.querySelector(".casehead")?.replaceWith(caseHeader());
}

export function caseScreen() {
  const p = pr!;
  const body = p.phase === "intake" ? intakeView() : p.phase === "discovery" ? discoveryView() : p.phase === "motions" ? motionsView()
    : p.phase === "plea" ? pleaView() : p.phase === "trial" ? trialView() : verdictView();
  return h("div", null, caseHeader(), body,
    h("nav", { class: "tabs" },
      h("button", { class: "on" }, "Case"),
      h("button", { onclick: openBoard }, "Notes"),
      h("button", { onclick: openDocs }, "Documents")));
}

export function next(label: string, phase: CaseProgress["phase"], extra?: () => void) {
  return h("button", { class: "wide", style: { marginTop: "22px" }, onclick: () => { extra?.(); setPhase(pr!, phase); save(); rerender(); window.scrollTo(0, 0); } }, label);
}

export function intakeView() {
  const c = cf(), cl = client(c);
  return h("div", { class: "stack" },
    h("div", { class: "paper" }, h("span", { class: "stamp" }, "INTAKE"), h("h3", null, c.charge.name), h("div", { class: "typed" }, c.setting)),
    h("div", { class: "frame clientcard" }, portrait(cl.portraitSeed, cl.name),
      h("div", null, h("h3", null, cl.name), h("div", { class: "meta" }, cl.role),
        h("p", { class: "small", style: { marginTop: "6px" } }, "Your client is waiting in the chair across the desk. What they tell you, and what they don't, shapes everything after."),
        h("button", { class: "small", onclick: () => talk(cl.id, "intake") }, `Talk to ${cl.name.split(" ")[0]}`))),
    next("Start discovery", "discovery"));
}

export function discoveryView() {
  const c = cf(), p = pr!;
  const people = knownCharacters(c, p).map((ch) => {
    return h("div", { class: "item" }, portrait(ch.portraitSeed, ch.name),
      h("div", null, h("b", null, ch.name), h("span", { class: "meta" }, `${ch.role} · ${attitudeWord(p.attitudes[ch.id] ?? 0)}${ch.testifies ? " · prosecution witness" : ""}${ch.hidden ? " · you found them" : ""}`)),
      h("button", { class: "small", onclick: () => talk(ch.id, "interview") }, "Talk"));
  });
  const log = (p.investigations ?? []).slice().reverse().map((inv) => h("div", { class: "paper inv" },
    h("div", { class: "ask" }, `“${inv.ask}”`),
    h("div", { class: "typed" }, inv.narration),
    inv.findings.map((id) => { const f = c.facts.find((x) => x.id === id); return f ? h("div", { class: "margin" }, `${f.helpsDefense ? "Finding" : "Finding (hurts your client)"}: ${f.text}`) : null; }),
    inv.sealed ? h("div", { class: "margin" }, "The records are sealed at the court. Ask the judge to release them (below).") : null,
    inv.contact ? h("div", { class: "margin" }, `New contact: ${c.characters.find((x) => x.id === inv.contact)?.name}. They're in your contacts now.`) : null,
    h("div", { class: "cost" }, inv.money ? `Cost: ${dollars(inv.money)}` : "No cost")));
  return h("div", null,
    h("div", { class: "paper" }, h("span", { class: "stamp" }, "DISCOVERY"), h("h3", null, "The DA's discovery packet"),
      h("p", { class: "small", style: { margin: 0 } }, "The police report, the evidence list and the prosecution's witnesses. Everything else, you have to dig up."),
      h("button", { class: "ghost small", style: { marginTop: "10px", color: "#5c4826", borderColor: "#8a7244" }, onclick: openDocs }, "Read the packet")),
    h("div", { class: "section-title" }, "Investigate"),
    h("p", { class: "muted small" }, "Say what you want done, in your own words: talk to someone, track a person down, subpoena records, visit the scene. For a subpoena, say what records and why the defense needs them: the judge reads that before releasing them. Take as long as you like. Some work costs money."),
    investigateBox(),
    recordsView(),
    sealedView(),
    h("div", { class: "section-title" }, "Your contacts"), people,
    log.length ? h("div", null, h("div", { class: "section-title" }, "Investigation log"), h("div", { class: "stack" }, log)) : null,
    next("Close discovery and go to motions", "motions"));
}

/**
 * The judge reviews a request to release subpoenaed records, in chambers (D45): the request that
 * went with the subpoena, or a renewed one. Scored, then one roll; dice before findings (L3).
 */
async function judgeRelease(lead: Lead, text: string, out: HTMLElement) {
  const c = cf(), p = pr!;
  out.replaceChildren(h("p", { class: "thinking" }, `${c.judge.name} reviews your request in chambers`));
  const sc = await evaluate(agent, c, p, "release", `A defense subpoena duces tecum (PC 1326) for records held by someone outside the case: ${lead.label}. The records have arrived sealed. The judge reviews the defense's request privately, in chambers, before anyone sees them; the People aren't heard. The request below is what the defense wrote with the subpoena (or a renewed request).`, text);
  const r = releaseRecords(c, p, career!, lead.id, sc.score);
  if (r.error || !r.dice) { out.replaceChildren(h("p", { class: "muted" }, r.error ?? "")); return; }
  const again = !r.released && canRequestRelease(p, lead.id);
  const review: Review = { ...sc, effectNote: r.released ? "Released: the records are yours."
    : sc.score < MIN_WINNING_SCORE ? `Too weak to win, whatever the die says.${again ? " You can renew the request once, with a better reason." : ""}`
    : `Denied on the roll.${again ? " You can renew the request once." : ""}` };
  addDoc(p, "note", `Request to release subpoenaed records: ${lead.label}`, `${text}\n\nReviewed in chambers. ${r.released ? "RELEASED" : "DENIED"}\n\n— Commentary —\n${critiqueText(sc)}`);
  save();
  await showDice(r.dice, r.released ? `${c.judge.name} releases the records.` : "The records stay sealed.");
  out.replaceChildren(
    h("p", { class: `line system ${r.released ? "good" : "bad"}` }, r.released
      ? `${c.judge.name} releases the records to the defense.`
      : `${c.judge.name} won't release the records. They stay sealed.`),
    ...(r.released ? [h("div", { class: "paper" }, h("b", null, releasedTitle(lead)), h("div", { class: "typed", style: { whiteSpace: "pre-wrap" } }, recordsBody(c, lead)))] : []),
    ...(r.released ? [h("p", { class: "muted small" }, "They're filed under Released records here and in Documents. Use them only if you choose; the People only see what you put on your exhibit list.")] : []),
    commentaryPanel(review, "release"),
    h("button", { class: "wide", onclick: () => { rerender(); } }, "Back to discovery"));
  for (const f of r.found) toast(`New finding: ${f.text}`, 5000);
}

/** Records the judge released, to reread any time (L39). */
function recordsView() {
  const docs = releasedRecords(cf(), pr!);
  if (!docs.length) return null;
  return h("div", null,
    h("div", { class: "section-title" }, "Released records"),
    h("div", { class: "stack" }, docs.map((d) => h("details", { class: "paper" },
      h("summary", null, h("b", null, d.title)),
      h("div", { class: "typed", style: { whiteSpace: "pre-wrap" } }, d.body)))));
}

/** Records the judge wouldn't release: one renewed request (D45). */
function sealedView() {
  const c = cf(), p = pr!;
  const waiting = sealedLeads(c, p);
  if (!waiting.length) return null;
  return h("div", null,
    h("div", { class: "section-title" }, "Sealed at the court"),
    h("p", { class: "muted small" }, "Records the judge wouldn't release. You can renew the request once, in chambers: say more specifically how they could help on a real issue in this case."),
    h("div", { class: "stack" }, waiting.map((lead) => h("div", { class: "frame stack" },
      h("h3", { style: { margin: 0 } }, lead.label),
      canRequestRelease(p, lead.id)
        ? composer("Why does the defense need these records?", "Renew the request", (text, out) => judgeRelease(lead, text, out))
        : h("p", { class: "muted small" }, "The judge has ruled and won't revisit it.")))));
}

export function investigateBox() {
  const c = cf(), p = pr!;
  const ta = h("textarea", { rows: "3", placeholder: "What do you want to do?", "aria-label": "What do you want to investigate?" }) as HTMLTextAreaElement;
  const out = h("div");
  const go = h("button", null, "Do it") as HTMLButtonElement;
  go.addEventListener("click", async () => {
    const ask = ta.value.trim();
    if (ask.length < 8) { toast("Say what you want done."); ta.focus(); return; }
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
      const lead = r.inv.sealed && c.leads.find((l) => l.id === r.inv.sealed);
      // The subpoena's records arrive sealed; the request to release them went with it (D45).
      if (lead) { out.replaceChildren(h("p", { class: "line system" }, r.inv.narration)); await judgeRelease(lead, ask, out); return; }
      rerender();
    } catch (e) {
      out.replaceChildren(h("p", { class: "muted" }, agentErrorText(e)));
      go.disabled = false; ta.disabled = false;
    }
  });
  return h("div", { class: "stack" }, ta, h("div", { class: "row" }, h("span", { class: "spacer" }), go), out);
}
