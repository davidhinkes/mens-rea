// The shared argument composer, bluff checks and the commentary panel (D25, D26).
import { boardItems, challengeClaims } from "../engine/game";
import { type ClaimCheck, type Review } from "../engine/types";
import { type ArgumentKind, type Score } from "../harness/director";
import { diceLine, h, toast } from "./kit";
import { career, pr, cf, agentErrorText } from "./state";
import { save } from "./flow";
import { openBoard } from "./sheets";
import { objectionLines } from "./words";
import { micButton, stopListening } from "./voice";

export function composer(placeholder: string, submitLabel: string, run: (text: string, out: HTMLElement) => Promise<void>) {
  const ta = h("textarea", { placeholder, "aria-label": placeholder }) as HTMLTextAreaElement;
  const out = h("div");
  const btn = h("button", null, submitLabel) as HTMLButtonElement;
  btn.addEventListener("click", async () => {
    stopListening();
    const text = ta.value.trim();
    if (text.length < 15) { toast("Say a bit more than that."); ta.focus(); return; }
    btn.disabled = true; ta.disabled = true;
    try { await run(text, out); } catch (e) { out.replaceChildren(h("p", { class: "muted" }, agentErrorText(e))); btn.disabled = false; ta.disabled = false; }
  });
  return h("div", { class: "stack" }, ta, h("div", { class: "row" }, h("button", { class: "ghost small", onclick: openBoard }, "Check notes"), micButton(ta), h("span", { class: "spacer" }), btn), out);
}

export const SCORE_WORDS = ["", "Nonsense", "Weak", "Adequate", "Strong", "Excellent"];

export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`;

export type Checked = Review;

/** Let the prosecution try to call out claims that aren't in the record. */
/**
 * The People challenge claims beyond the record (D25). Each challenged claim is shown as a real
 * exchange: the objection and its ground, the judge's ruling with the reason, the dice and the
 * rule, inline in `into` where the player can read it (L29). Unchallenged claims show only in
 * the commentary.
 */
export async function checkBluffs(sc: Score, kind: ArgumentKind, into: HTMLElement): Promise<Checked> {
  const c = cf(), p = pr!;
  if (!sc.claims_outside_record?.length || kind === "advice") return sc;
  const r = challengeClaims(c, p, career!, sc.claims_outside_record, sc.score);
  const shown = r.results.filter((x) => x.challenged);
  if (shown.length) into.append(objectionBlock(kind, shown));
  save();
  return { ...sc, score: r.score, challenges: r.results, original: sc.score };
}

const OBJECTION_LAW: Partial<Record<ArgumentKind, string>> = {
  closing: "CALCRIM 222: what the lawyers say is not evidence. In closing, counsel may argue what the evidence means and fair inferences from it, but may not add facts the jury never heard.",
  cross: "EC 765 / 767: the court controls how witnesses are questioned. A question that assumes a fact no one has testified to is improper, because the jury hears the fact in the question itself.",
};

export function objectionBlock(kind: ArgumentKind, list: ClaimCheck[]): HTMLElement {
  const law = OBJECTION_LAW[kind];
  return h("div", { class: "frame stack objections" },
    h("div", { class: "section-title", style: { margin: 0 } }, list.length === 1 ? "Objection" : `Objections (${list.length})`),
    list.map((x) => h("div", { class: "stack objection" },
      objectionLines(kind, x, cf().prosecutor.name, cf().judge.name).map((t, i) => h("div", { class: `line system ${i === 0 ? "" : x.caught ? "bad" : "good"}` }, t)),
      x.dice ? diceLine(x.dice) : h("div", { class: "line dice" }, "No roll: it contradicts the record outright, so the objection is automatic."))),
    law ? h("p", { class: "small muted", style: { margin: 0 } }, `The rule: ${law}`) : null);
}

/** Put into words what the engine says an argument did. Formatting only: no game math here (L4). */
export function effectText(sc: Review, kind: ArgumentKind) {
  if (sc.effectNote) return sc.effectNote;
  const e = sc.effect;
  if (!e) return "";
  const parts = [
    e.roll ? `${signed(e.roll)} to ${kind === "closing" ? "the jury's roll" : "your roll"}` : "",
    e.jury ? `jury mood ${signed(e.jury)}` : "",
    e.strength || kind !== "counter" ? `the prosecution's case ${signed(e.strength)}${kind === "closing" ? " (closings count double)" : ""}` : "",
  ].filter(Boolean);
  const text = parts.join(", ").replace(/^./, (c) => c.toUpperCase());
  const extra = kind === "opening" && sc.claims_outside_record?.length ? " Anything you promised that your evidence doesn't back up can be thrown back at you in the prosecution's closing."
    : kind === "direct" ? " What the People's cross did is shown above." : "";
  return text ? `${text}.${extra}` : extra.trim();
}

const claimOutcome = (x: ClaimCheck) => !x.challenged && !x.caught ? "not in your notes; the People didn't object."
  : x.caught ? (x.contradicts ? "contradicts the record; objection sustained." : "not in evidence; objection sustained.")
  : "not in evidence; objection overruled, so it got past.";

export function critiqueText(sc: Checked) {
  return [`Score ${sc.score}/5 (${SCORE_WORDS[sc.score]}). ${sc.note}`,
    sc.challenges?.length ? `Off the record: ${sc.challenges.map((x) => `"${x.claim}" (${claimOutcome(x)}${x.why ? ` ${x.why}` : ""})`).join("; ")}` : "",
    sc.strengths.length ? `Worked: ${sc.strengths.join(" ")}` : "",
    sc.weaknesses.length ? `Hurt it: ${sc.weaknesses.join(" ")}` : "",
    sc.law_notes ? `The law: ${sc.law_notes}` : ""].filter(Boolean).join("\n");
}

export function commentaryPanel(sc: Checked, kind: ArgumentKind) {
  const check = (ok: boolean, label: string, detail?: string) =>
    h("div", { class: `crit ${ok ? "ok" : "no"}` }, h("span", { class: "mark", "aria-hidden": "true" }, ok ? "✓" : "✗"), h("span", null, label, detail ? h("span", { class: "muted" }, ` · ${detail}`) : null));
  const board = boardItems(cf(), pr!);
  const cited = sc.evidence_cited.map((id) => board.find((b) => b.id === id)?.title ?? id);
  return h("div", { class: "frame coach stack" },
    h("div", { class: "section-title", style: { margin: 0 } }, "Commentary"),
    h("div", { class: "score" },
      h("div", { class: "big" }, `${sc.score}/5`),
      h("div", null, h("div", { class: "phase-name" }, SCORE_WORDS[sc.score] ?? ""), h("p", { class: "small", style: { margin: 0 } }, sc.note))),
    h("div", { class: "effect" }, effectText(sc, kind)),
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
      h("ul", null, sc.challenges.map((x) => h("li", null, `“${x.claim}” — ${claimOutcome(x)}${x.why ? ` ${x.why}` : ""}`))),
      sc.original !== undefined && sc.original !== sc.score ? h("p", { class: "small muted", style: { margin: "4px 0 0" } }, `Caught bluffs cost you: score ${sc.original} → ${sc.score}, and the court trusts you less.`) : null) : null,
    sc.strengths.length ? h("div", null, h("div", { class: "coach-h good" }, "What worked"), h("ul", null, sc.strengths.map((x) => h("li", null, x)))) : null,
    sc.weaknesses.length ? h("div", null, h("div", { class: "coach-h bad" }, "What hurt it"), h("ul", null, sc.weaknesses.map((x) => h("li", null, x)))) : null,
    sc.law_notes ? h("div", { class: "tip" }, h("div", { class: "coach-h" }, "The law here"), h("p", { style: { margin: 0 } }, sc.law_notes)) : null,
    h("details", { class: "small muted" }, h("summary", null, "How scoring works"),
      h("p", { style: { marginTop: "8px" } }, "A neutral scorer reads your argument against your case notes and California law. It checks four things: is your reasoning sound (plain English is fine, no citations needed), is it backed by things in your case notes, does it address the real issue, and is it persuasive for this audience? You can bluff: claims beyond your notes aren't scored down, but the prosecution may call them out, which costs you points and credibility with the court."),
      h("p", null, "1 Nonsense (can't win) · 2 Weak (−5) · 3 Adequate (0) · 4 Strong (+4) · 5 Excellent (+7). The number is added to the d20 roll, so a strong argument usually wins and a weak one usually loses; the die decides close calls.")));
}
