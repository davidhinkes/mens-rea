// The office: client board, closed files, new cases from the mail.
import { newProgress, takeCase } from "../../engine/game";
import { BACKSTORIES } from "../../engine/rules";
import { type CaseFile } from "../../engine/types";
import { AgentError } from "../../harness/agent";
import { generateCase } from "../../harness/director";
import { h, portrait, toast } from "../kit";
import { rerender, go, setPr, setGenStatus, vance, agent, store, career, cases, screen, genStatus, saveCareer, client, dollars, agentErrorText } from "../state";
import { save } from "../flow";

export function topbar() {
  const c = career!;
  return h("div", { class: "topbar" },
    h("div", { class: "who" }, h("b", null, c.name), h("span", { class: "muted small" }, BACKSTORIES[c.backstory].name)),
    h("div", { class: "stat" }, "Reputation", h("b", null, String(c.reputation))),
    h("div", { class: "stat" }, "Money", h("b", null, dollars(c.money))));
}

export function officeScreen() {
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
      h("button", { onclick: () => { go("case"); } }, "Back to the case")) : null,
    h("div", { class: "section-title" }, "Clients waiting"),
    board.length ? h("div", { class: "stack" }, board.map((b) => boardCard(b, !!active))) : h("p", { class: "muted" }, "Nobody's waiting. Check the mail."),
    h("div", { style: { marginTop: "16px" } }, mail),
    c.closed.length ? h("div", null, h("div", { class: "section-title" }, "Closed files"),
      c.closed.slice().reverse().map((x) => h("div", { class: "item nopic" }, h("div", null, h("b", null, x.title), h("span", { class: "meta" }, outcomeLabel(x.outcome))), h("span", { class: "muted small" }, dollars(x.fee))))) : null,
    h("div", { style: { marginTop: "36px", textAlign: "center" } }, h("button", { class: "ghost small", onclick: () => { go("title"); } }, "Title screen")));
}

export function outcomeLabel(o: string) {
  return ({ plea: "Plea deal", acquittal: "Acquitted", lesser: "Convicted of lesser charge", hung: "Hung jury", guilty: "Convicted" } as Record<string, string>)[o] ?? o;
}

export function boardCard(b: CaseFile, busy: boolean) {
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

export function beginCase(b: CaseFile) {
  takeCase(b, career!);
  setPr(newProgress(b, career!));
  save();
  go("case");
  if (b.fee.retainer) toast(`Retainer received: ${dollars(b.fee.retainer)}`);
}

export async function checkMail() {
  if (!career || genStatus) return;
  // Writing a case takes about half a minute: show the step and a running clock so it never
  // looks stuck (L28).
  const t0 = Date.now();
  let step = "Opening the mail";
  const tick = () => { setGenStatus(`${step} · ${Math.round((Date.now() - t0) / 1000)}s`); if (screen === "office") rerender(); };
  tick();
  const clock = setInterval(tick, 1000);
  try {
    const nc = await generateCase(agent, career, vance, (t) => { step = t.replace(/\.+$/, ""); tick(); });
    cases[nc.id] = nc;
    await store.set(`case-${nc.id}`, nc);
    career.board.push(nc.id);
    saveCareer();
    toast(`New client: ${client(nc).name}`);
  } catch (e) {
    toast(e instanceof AgentError ? agentErrorText(e) : "The case that came in was a mess. Try again.", 4000);
  } finally {
    clearInterval(clock);
  }
  setGenStatus("");
  if (screen === "office") rerender();
}
