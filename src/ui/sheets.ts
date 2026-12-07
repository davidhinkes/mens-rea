// Slide-up sheets: case notes, documents, and the evidence picker.
import { exhibitsInEvidence, boardItems, evidenceWeight } from "../engine/game";
import { h } from "./kit";
import { pr, cf } from "./state";

export function sheet(...kids: (Node | string | null | Node[])[]) {
  const bg = h("div", { class: "sheet-bg", role: "dialog" });
  const close = () => bg.remove();
  bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
  bg.append(h("div", { class: "sheet" }, h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { class: "spacer" }), h("button", { class: "ghost small", onclick: close }, "Close")), ...kids.flat()));
  document.body.append(bg);
  return close;
}

export function openBoard() {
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

export function openDocs() {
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

export function pickEvidence(onPick: (item: { id: string; title: string; text: string; label?: string }) => void, inCourt = false) {
  const items = boardItems(cf(), pr!).filter((i) => !i.suppressed);
  let close = () => {};
  const row = (i: { id: string; title: string; text: string; label?: string }, btn: string) => h("div", { class: "boarditem" },
    h("div", { class: "row" }, h("b", { class: "spacer" }, i.label ? `${i.label}: ${i.title}` : i.title),
      h("button", { class: "small", onclick: () => { close(); onPick(i); } }, btn)), h("div", { class: "txt small" }, i.text));
  if (!inCourt) { close = sheet(h("h2", null, "Show them something"), items.map((i) => row(i, "Show"))); return; }
  // On the stand (D40): exhibits in evidence go up for the witness and the jury; the rest of the
  // file is only for the witness's eyes (to jog a memory or catch them out), and isn't evidence.
  const ex = exhibitsInEvidence(cf(), pr!);
  const inEv = new Set(ex.map((x) => x.id));
  const rest = items.filter((i) => !inEv.has(i.id));
  close = sheet(h("h2", null, "Show the witness something"),
    h("div", { class: "section-title" }, "In evidence: the jury sees it too"),
    ex.length ? ex.map((x) => row(x, "Show")) : h("p", { class: "small muted" }, "Nothing admitted yet."),
    rest.length ? h("div", { class: "section-title" }, "Your file: only the witness sees it") : null,
    rest.length ? h("p", { class: "small muted" }, "Not evidence. Showing it can jog a memory or catch a witness out, and what they say about it is testimony.") : null,
    rest.map((i) => row(i, "Show")));
}
