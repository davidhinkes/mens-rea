// Pretrial motions: one hearing, one roll (D27, D31).
import { addDoc, fileMotion, legalBar, motionForClass, motionMods, motionTarget, BAR_WORDS, rulingGranted } from "../../engine/game";
import { MIN_WINNING_SCORE } from "../../engine/rules";
import { classifyMotion, evaluate, narrateRuling } from "../../harness/director";
import { h, showDice } from "../kit";
import { rerender, agent, career, pr, cf } from "../state";
import { save } from "../flow";
import { next } from "./case";
import { composer, SCORE_WORDS, checkBluffs, critiqueText, commentaryPanel } from "../argue";

export function motionsView() {
  const c = cf(), p = pr!;
  const filed = p.docs.filter((d) => d.kind === "ruling");
  const max = 3;
  const left = max - filed.length;
  return h("div", { class: "stack" },
    h("p", null, `${c.judge.name} will hear up to ${max} pretrial motions, in your own words. Plain English is fine.`),
    filed.map((d) => h("div", { class: "paper" }, h("span", { class: "stamp inline" }, rulingGranted(d.body) ? "GRANTED" : "DENIED"), h("h3", null, d.title.replace(/^Ruling: /, "")), h("div", { class: "typed" }, d.body))),
    left > 0
      ? h("div", { class: "frame stack" }, h("div", { class: "section-title", style: { margin: 0 } }, `File a motion (${left} left)`),
        composer("Your motion", "File the motion", async (text, out) => {
          out.replaceChildren(h("p", { class: "thinking" }, `The clerk dockets your motion and ${c.judge.name} reads it`));
          const [mc, sc] = await Promise.all([
            classifyMotion(agent, c, p, text),
            evaluate(agent, c, p, "motion", "A defense pretrial motion of the lawyer's own design. Judge whether it asks for a real remedy, gives a sound legal reason (plain words are fine), and is backed by the case notes.", text),
          ]);
          // One hearing, one ruling: the People respond (calling out anything off the record),
          // the court shows what it takes to win, then rules. The only roll the player watches is the judge's.
          const hearing = h("div", { class: "stack" });
          out.replaceChildren(hearing);
          const sc2 = await checkBluffs(sc, "motion", hearing);
          const m = motionForClass(c, p, mc);
          const bar = legalBar(c, p, m, mc.bar);
          const dc = motionTarget(p, career!, bar, sc2.score);
          const bonus = motionMods(career!, m).reduce((n, x) => n + x.value, 0);
          const need = Math.max(2, Math.min(20, dc - bonus));
          const canWin = sc2.score >= MIN_WINNING_SCORE;
          hearing.prepend(h("div", { class: "frame stack assess" },
            h("div", null, h("div", { class: "phase-name" }, "Docketed as"), h("h3", null, m.name)),
            h("div", { class: "bars" },
              h("div", null, h("div", { class: "lbl" }, "Legal bar"), h("div", { class: "val" }, `${BAR_WORDS[bar]} (${bar}/5)`)),
              h("div", { class: "vs" }, "vs"),
              h("div", null, h("div", { class: "lbl" }, "Your argument"), h("div", { class: "val" }, `${SCORE_WORDS[sc2.score]} (${sc2.score}/5)`))),
            mc.barReason ? h("p", { class: "small muted", style: { margin: 0 } }, mc.barReason) : null,
            h("div", { class: "need" }, canWin ? `You need ${need} or better on the d20` : "Too weak to win: the court won't grant it")));
          sc2.effectNote = canWin
            ? `Your argument (${sc2.score}/5) against a ${BAR_WORDS[bar].toLowerCase()} legal bar (${bar}/5): you needed ${need} or better on the d20.`
            : "Too weak to win, whatever the die says.";
          const dice = fileMotion(c, p, career!, m, sc2.score, bar);
          save();
          const nar = narrateRuling(agent, c, m, text, dice.success); // written while the die rolls
          const wait = h("p", { class: "thinking" }, `${c.judge.name} rules`);
          hearing.append(wait);
          await new Promise((r) => setTimeout(r, 1400)); // a beat to read the numbers
          await showDice(dice);
          const n = await nar;
          wait.remove();
          const effect = dice.success ? orderText(m) : "No change.";
          const ruling = `${c.prosecutor.name}: ${n.prosecutor}\n\n${c.judge.name}: ${n.judge}\n\nORDER: ${dice.success ? "GRANTED" : "DENIED"}. ${effect}`;
          addDoc(p, "motion", m.name, `${text}\n\n— Commentary —\n${critiqueText(sc2)}`);
          addDoc(p, "ruling", `Ruling: ${m.name}`, ruling);
          save();
          hearing.append(h("div", { class: "paper" }, h("span", { class: "stamp inline" }, dice.success ? "GRANTED" : "DENIED"), h("h3", null, "Ruling"),
            h("div", { class: "typed" }, ruling)),
            commentaryPanel(sc2, "motion"),
            h("button", { class: "small", onclick: () => rerender() }, "Back to motions"));
        }))
      : h("p", { class: "muted" }, "You've used all your pretrial motions."),
    next("Done with motions: hear the prosecution's offer", "plea"));
}

export function orderText(m: { effects: { kind: string; evidenceId?: string; amount?: number }[] }) {
  const c = cf();
  return m.effects.map((e) => e.kind === "suppress" ? `${c.evidence.find((x) => x.id === e.evidenceId)?.name ?? "The evidence"} is suppressed.`
    : e.kind === "reduce_charge" ? `The ${c.charge.name.toLowerCase()} count is dismissed; ${c.lesserCharge?.name.toLowerCase() ?? "the lesser charge"} remains.`
    : e.kind === "jury" ? "The jury will hear it." : e.kind === "strength" ? `The prosecution's case weakens (${e.amount}).` : "").filter(Boolean).join(" ") || "Granted, but it changes little.";
}
