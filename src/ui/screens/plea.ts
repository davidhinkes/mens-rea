// Plea bargaining: the offer, one counter, advising the client.
import { acceptPlea, addDoc, clientFollows, counterPlea, pleaTierIndex, setPhase, argumentRollMod } from "../../engine/game";
import { MIN_WINNING_SCORE } from "../../engine/rules";
import { evaluate } from "../../harness/director";
import { h, portrait, showDice } from "../kit";
import { rerender, agent, career, pr, cf, client, attitudeWord } from "../state";
import { save } from "../flow";
import { refreshHeader } from "./case";
import { composer, checkBluffs, critiqueText, commentaryPanel } from "../argue";

export function pleaView() {
  const c = cf(), p = pr!;
  const idx = pleaTierIndex(c, p);
  const tier = c.pleaTiers[idx];
  const cl = client(c);
  // The offer document is written by makeOffer (a phase follow-up), never while drawing (L25).
  const offer = p.offerTier === idx ? [...p.docs].reverse().find((d) => d.kind === "offer") : undefined;
  if (!offer) return h("div", { class: "stack" }, h("p", { class: "thinking" }, `${c.prosecutor.name} drafts the People's offer`));
  return h("div", { class: "stack" },
    h("div", { class: "row" }, h("div", { style: { width: "64px" } }, portrait(c.prosecutor.portraitSeed, c.prosecutor.name)), h("div", null, h("b", { class: "sc" }, c.prosecutor.name), h("div", { class: "meta" }, "For the People"))),
    h("div", { class: "paper" }, h("span", { class: "stamp" }, "OFFER"), h("h3", null, "The People's offer"), h("div", { class: "typed" }, offer.body)),
    !p.pleaCountered
      ? h("details", { class: "frame" }, h("summary", { class: "sc", style: { cursor: "pointer", color: "var(--brass)" } }, "Counter the offer (once)"),
        composer("Your counteroffer", "Make the counteroffer", async (text, out) => {
          out.replaceChildren(h("p", { class: "thinking" }, `${c.prosecutor.name} considers it`));
          const objections = h("div");
          const raw = await evaluate(agent, c, p, "counter", `Counter to the plea offer "${tier.terms}"`, text);
          out.replaceChildren(objections); // the People's objections and your answer show here (D34)
          const sc = await checkBluffs(raw, "counter", objections);
          addDoc(p, "note", "Your counteroffer", `${text}\n\n— Commentary —\n${critiqueText(sc)}`);
          const dice = counterPlea(c, p, career!, sc.score);
          refreshHeader();
          sc.effect = { strength: 0, jury: 0, roll: argumentRollMod(sc.score) };
          if (sc.score < MIN_WINNING_SCORE) sc.effectNote = "Too weak to win, whatever the die says.";
          save();
          await showDice(dice, dice.success ? "The prosecutor sweetens the deal." : "The prosecutor holds firm.");
          out.replaceChildren(objections, commentaryPanel(sc, "counter"));
          out.append(h("button", { class: "small", onclick: () => rerender() }, dice.success ? "See the new offer" : "Back to the offer"));
        }))
      : h("p", { class: "muted small" }, p.offerImproved ? "Your counter moved the prosecutor." : "The prosecutor wouldn't budge on your counter."),
    h("p", { class: "muted" }, `${cl.name} decides, but listens to you. Trust: ${attitudeWord(p.attitudes[cl.id] ?? 0).toLowerCase()}.`),
    h("button", { onclick: () => advise(true) }, `Advise ${cl.name.split(" ")[0]} to take the deal`),
    h("button", { class: "blood", onclick: () => advise(false) }, "Advise going to trial"));
}

export async function advise(take: boolean) {
  const c = cf(), p = pr!, cl = client(c);
  if (!take) {
    addDoc(p, "note", "Plea rejected", `On counsel's advice, ${cl.name} rejected the prosecution's offer. The case goes to trial.`);
    p.trialStep = "list"; setPhase(p, "trial"); save(); rerender(); window.scrollTo(0, 0);
    return;
  }
  const f = clientFollows(c, p, career!);
  if (f.dice) await showDice(f.dice, f.follows ? `${cl.name} agrees.` : `${cl.name} refuses the deal.`);
  if (f.follows) {
    acceptPlea(c, p);
    addDoc(p, "verdict", "Plea entered", `${cl.name} pleads guilty on the following terms: ${p.result!.text}`);
  } else {
    addDoc(p, "note", "Client refused the plea", `${cl.name} refused the prosecution's offer against counsel's advice. The case goes to trial.`);
    p.trialStep = "list"; setPhase(p, "trial");
  }
  save(); rerender(); window.scrollTo(0, 0);
}
