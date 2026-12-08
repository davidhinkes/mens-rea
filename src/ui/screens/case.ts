// The case screen frame (header, tabs) and the intake and discovery phases.
import { addDoc, applyInvestigation, caseStrength, knownCharacters, releaseRecords, sealedLeads, setPhase } from "../../engine/game";
import { PHASES, type CaseProgress } from "../../engine/types";
import { evaluate, investigate, releaseObjection } from "../../harness/director";
import { type Review } from "../../engine/types";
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
    h("p", { class: "muted small" }, "Say what you want done, in your own words: talk to someone, track a person down, subpoena records, visit the scene. Take as long as you like. Some work costs money."),
    investigateBox(),
    sealedView(),
    h("div", { class: "section-title" }, "Your contacts"), people,
    log.length ? h("div", null, h("div", { class: "section-title" }, "Investigation log"), h("div", { class: "stack" }, log)) : null,
    next("Close discovery and go to motions", "motions"));
}

/** Subpoenaed records waiting at the court: ask the judge to release them (D43, PC 1326). */
function sealedView() {
  const c = cf(), p = pr!;
  const waiting = sealedLeads(c, p);
  if (!waiting.length) return null;
  return h("div", null,
    h("div", { class: "section-title" }, "Sealed at the court"),
    h("p", { class: "muted small" }, "Records you subpoena go to the court, not to you. Tell the judge why the defense needs them: a real reason they could help on an issue in this case, in plain words. The People may object. If the judge isn't persuaded, they stay sealed and you can ask again. Released records come into evidence at trial once you list them."),
    h("div", { class: "stack" }, waiting.map((lead) => h("div", { class: "frame stack" },
      h("h3", { style: { margin: 0 } }, lead.label),
      composer("Why does the defense need these records?", "Ask the judge to release them", async (text, out) => {
        out.replaceChildren(h("p", { class: "thinking" }, `${c.prosecutor.name} reads your request`));
        // The People may object to the release (D44); the judge weighs it with the defense's reason.
        const obj = await releaseObjection(agent, c, lead.label, text);
        const objLine = obj.objects
          ? h("p", { class: "line" }, h("b", null, `${c.prosecutor.name}: `), `Objection, Your Honor. ${obj.ground}. `, obj.argument)
          : h("p", { class: "line system" }, `${c.prosecutor.name} doesn't object.`);
        out.replaceChildren(objLine, h("p", { class: "thinking" }, `${c.judge.name} considers the request`));
        const sc = await evaluate(agent, c, p, "release", `A defense request that the court release records produced under a subpoena duces tecum (PC 1326): ${lead.label}. The judge hasn't seen what's in them yet, and neither has the lawyer. ${obj.objects ? `The People object (${obj.ground}): ${obj.argument}` : "The People don't object."}`, text);
        const r = releaseRecords(c, p, lead.id, sc.score);
        if (r.error) { out.replaceChildren(h("p", { class: "muted" }, r.error)); return; }
        const review: Review = { ...sc, effectNote: r.released ? "Released: the records are yours." : "Denied for now: the records stay sealed. You can ask again with a better reason." };
        addDoc(p, "note", `Request to release subpoenaed records: ${lead.label}`, `${text}\n\n${obj.objects ? `${c.prosecutor.name} (objection: ${obj.ground}): ${obj.argument}` : "The People did not object."}\n\n${r.released ? "RELEASED" : "DENIED"}\n\n— Commentary —\n${critiqueText(sc)}`);
        save();
        out.replaceChildren(objLine,
          h("p", { class: `line system ${r.released ? "good" : "bad"}` }, r.released
            ? `${c.judge.name} releases the records to the defense.`
            : `${c.judge.name} isn't persuaded the defense has shown a real need. The records stay sealed.`),
          ...(r.released && !r.found.length ? [h("div", { class: "margin" }, "You read the records. Nothing in them matters to this case.")] : []),
          ...r.found.map((f) => h("div", { class: "margin" }, `${f.helpsDefense ? "In the records" : "In the records (hurts your client)"}: ${f.text}`)),
          ...(r.released ? [h("p", { class: "muted small" }, "They're yours to review. Use them only if you choose: list them as exhibits before trial, or leave them in your file. The People only see what you list.")] : []),
          commentaryPanel(review, "release"),
          h("button", { class: "wide", onclick: () => { rerender(); } }, "Back to discovery"));
        for (const f of r.found) toast(`New finding: ${f.text}`, 5000);
      })))));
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
      if (r.inv.sealed) toast("The records went sealed to the court.");
      if (r.inv.contact) toast(`New contact: ${c.characters.find((x) => x.id === r.inv.contact)?.name}`);
      rerender();
    } catch (e) {
      out.replaceChildren(h("p", { class: "muted" }, agentErrorText(e)));
      go.disabled = false; ta.disabled = false;
    }
  });
  return h("div", { class: "stack" }, ta, h("div", { class: "row" }, h("span", { class: "spacer" }), go), out);
}
