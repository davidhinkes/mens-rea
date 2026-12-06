// Trial (witness list, opening, both cases, closing) and the verdict.
import { addDoc, brokenPromises, caseStrength, closeCase, rollVerdict, scoreClosing, scoreOpening, startingStrength, eligibleDefenseWitnesses, fileWitnessList, needsSubpoena, nextPeoplesWitness, waiveCross } from "../../engine/game";
import { MAX_DEFENSE_WITNESSES } from "../../engine/rules";
import { type Review, type CaseFile } from "../../engine/types";
import { evaluate, promisesKept } from "../../harness/director";
import { h, portrait, showDice, toast } from "../kit";
import { rerender, go, setPr, agent, career, pr, cf, dollars } from "../state";
import { save } from "../flow";
import { outcomeLabel } from "./office";
import { composer, checkBluffs, critiqueText, commentaryPanel } from "../argue";
import { midSentence } from "../words";
import { talk } from "../conversation";

export function trialView() {
  const c = cf(), p = pr!;
  const step = p.trialStep ?? "opening";
  if (step === "list") return witnessListView(() => { p.trialStep = "opening"; });
  if (step === "opening") {
    return h("div", { class: "stack" },
      h("p", null, `Courtroom 3, ${c.judge.name} presiding. Twelve tired Los Angeles County jurors in the box. ${c.prosecutor.name} has opened for the prosecution.`),
      h("div", { class: "section-title" }, "Your opening statement"),
      composer("Your opening statement", "Deliver the opening", async (text, out) => {
        out.replaceChildren(h("p", { class: "thinking" }, "The jury listens"));
        // Openings aren't interrupted: claims beyond the notes become promises the evidence must keep.
        const sc = await evaluate(agent, c, p, "opening", "Defense opening statement to the jury: a preview of what the evidence will show", text);
        p.openingPromises = sc.claims_outside_record ?? [];
        const review: Review = { ...sc, effect: scoreOpening(p, sc.score) };
        addDoc(p, "note", "Defense opening statement", `${text}\n\n— Commentary —\n${critiqueText(sc)}`);
        p.trialStep = "cross"; save();
        out.replaceChildren(h("p", { class: "muted" }, sc.score >= 4 ? "The jury leans in." : sc.score <= 2 ? "A juror checks the clock." : "The jury takes it in."), commentaryPanel(review, "opening"),
          h("button", { class: "wide", onclick: () => { rerender(); window.scrollTo(0, 0); } }, "The People call their witnesses"));
      }));
  }
  if (step === "cross") {
    // The People call their witnesses in their own order (D36); the defense only cross-examines.
    const done = c.characters.filter((x) => x.testifies && p.crossDone.includes(x.id));
    const next = nextPeoplesWitness(c, p);
    return h("div", null,
      h("p", null, `The People's case. ${c.prosecutor.name} calls each witness and examines them first; then it's your cross, for as long as you need. What comes out on the stand hits the prosecution harder than anything in discovery.`),
      done.length ? h("div", { class: "section-title" }, "have testified") : null,
      done.map((w) => h("div", { class: "item" }, portrait(w.portraitSeed, w.name),
        h("div", null, h("b", null, w.name), h("span", { class: "meta" }, w.role)),
        p.conversations.some((x) => x.characterId === w.id && x.context === "cross")
          ? h("button", { class: "ghost small", onclick: () => talk(w.id, "cross") }, "Transcript") : null)),
      next
        ? h("div", { class: "frame stack", style: { marginTop: "18px" } },
            h("p", { style: { margin: 0 } }, `${c.prosecutor.name}: "The People call ${next.name}."`),
            h("div", { class: "item" }, portrait(next.portraitSeed, next.name),
              h("div", null, h("b", null, next.name), h("span", { class: "meta" }, next.role))),
            h("div", { class: "row" },
              h("button", { class: "ghost small", onclick: () => { waiveCross(p, next.id); save(); rerender(); } }, "No questions"),
              h("span", { class: "spacer" }),
              h("button", { onclick: () => talk(next.id, "cross") }, "To the stand")))
        : h("div", { class: "stack", style: { marginTop: "18px" } },
            h("p", null, `${c.prosecutor.name}: "The People rest, Your Honor."`),
            h("button", { class: "wide", onclick: () => { p.trialStep = "defense"; save(); rerender(); window.scrollTo(0, 0); } }, "The defense case")));
  }
  if (step === "defense") {
    if (!p.defenseWitnesses) return witnessListView(() => { /* stays in the defense case */ });
    const wits = p.defenseWitnesses.map((id) => c.characters.find((x) => x.id === id)!).filter(Boolean);
    const t = p.testimony ?? {};
    return h("div", null,
      h("p", null, wits.length
        ? "The defense case. Call your witnesses: you ask open questions (no leading: the People will object), then the prosecution cross-examines them."
        : "You listed no witnesses. The defense can rest on the weakness of the People's case: the burden is theirs (CALCRIM 220)."),
      wits.length ? h("div", { class: "section-title" }, "defense witnesses") : null,
      wits.map((w) => h("div", { class: "item" }, portrait(w.portraitSeed, w.name),
        h("div", null, h("b", null, w.name), h("span", { class: "meta" }, [w.id === c.clientId ? "your client" : w.role,
          t[w.id]?.done ? (t[w.id].impeached ? "shaken on cross" : "held up on cross") : needsSubpoena(c, p, w.id) ? "under subpoena" : ""].filter(Boolean).join(" · "))),
        h("button", { class: "small", onclick: () => talk(w.id, "direct") }, t[w.id]?.done ? "Transcript" : "Call to the stand"))),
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
      // What happens in the courtroom shows inline, readable, before the jury goes out (L29).
      const hearing = h("div", { class: "stack" });
      out.replaceChildren(hearing);
      const unkept = promises.filter((_, i) => !kept[i]);
      if (unkept.length) {
        const res = brokenPromises(p, unkept);
        hearing.append(h("div", { class: "frame stack objections" },
          h("div", { class: "section-title", style: { margin: 0 } }, "The People's rebuttal"),
          res.map((x) => h("div", { class: "stack objection" },
            h("div", { class: "line system" }, `In your opening you told the jury: “${x.claim.replace(/[.!?]+$/, "")}.” No evidence at trial backed that up.`),
            h("div", { class: `line system ${x.caught ? "bad" : "good"}` }, x.caught
              ? `${c.prosecutor.name}: "In opening, counsel promised you ${midSentence(x.claim)}. Did you hear one witness say that? Neither did I." The jury notices: their mood toward you drops.`
              : `${c.prosecutor.name} doesn't press it. The broken promise passes without comment.`))),
          h("p", { class: "small muted", style: { margin: 0 } }, "Why: an opening statement previews what the evidence will show. When it doesn't show it, the other side gets to say so (CALCRIM 222: what the lawyers say is not evidence).")));
        p.promiseResults = res;
        save();
      }
      const sc = await checkBluffs(rawClosing, "closing", hearing);
      sc.effect = scoreClosing(p, sc.score);
      addDoc(p, "note", "Defense closing argument", `${text}\n\n— Commentary —\n${critiqueText(sc)}`);
      p.closingReview = sc;
      save();
      if (hearing.childElementCount) {
        // Let the player read what happened before the verdict replaces the screen.
        await new Promise<void>((done) => hearing.append(h("button", { class: "wide", onclick: () => done() }, "The jury retires to deliberate")));
      }
      out.replaceChildren(h("p", { class: "thinking" }, "The jury retires to deliberate"));
      await new Promise((r) => setTimeout(r, 1200));
      const { dice, result } = rollVerdict(c, p, career!);
      save();
      await showDice(dice, `The jury returns: ${outcomeLabel(result.outcome).toLowerCase()}.`);
      addDoc(p, "verdict", "Verdict", result.text);
      save(); rerender(); window.scrollTo(0, 0);
    }));
}

/** Pick and file the defense witness list (PC 1054.3). */
export function witnessListView(after: () => void) {
  const c = cf(), p = pr!;
  const elig = eligibleDefenseWitnesses(c, p);
  const picked = new Set<string>(p.defenseWitnesses ?? []);
  const count = h("span", { class: "muted small" });
  const fileBtn = h("button", { class: "wide" }) as HTMLButtonElement;
  const refresh = () => {
    count.textContent = `${picked.size} of ${MAX_DEFENSE_WITNESSES}`;
    fileBtn.textContent = picked.size ? "File the witness list" : "Call no witnesses";
  };
  const row = (w: CaseFile["characters"][number]) => {
    const btn = h("button", { class: "small ghost", "aria-pressed": "false" }) as HTMLButtonElement;
    const paint = () => { const on = picked.has(w.id); btn.textContent = on ? "Listed" : "List"; btn.className = on ? "small" : "small ghost"; btn.setAttribute("aria-pressed", String(on)); };
    btn.onclick = () => {
      if (picked.has(w.id)) picked.delete(w.id);
      else if (picked.size >= MAX_DEFENSE_WITNESSES) { toast(`At most ${MAX_DEFENSE_WITNESSES} witnesses.`); return; }
      else picked.add(w.id);
      paint(); refresh();
    };
    paint();
    const note = w.id === c.clientId
      ? `Your client. Testifying is ${w.name.split(" ")[0]}'s right, not a duty (5th Am). If ${w.name.split(" ")[0]} takes the stand, the People can cross-examine about anything relevant.`
      : needsSubpoena(c, p, w.id) ? "Doesn't want to help you: you'll have to subpoena them, and it'll show on the stand." : "Willing to testify.";
    return h("div", { class: "item" }, portrait(w.portraitSeed, w.name),
      h("div", null, h("b", null, w.name), h("span", { class: "meta" }, w.role), h("div", { class: "small muted" }, note)), btn);
  };
  fileBtn.onclick = () => {
    const err = fileWitnessList(c, p, [...picked]);
    if (err) { toast(err); return; }
    const names = [...picked].map((id) => c.characters.find((x) => x.id === id)!.name);
    addDoc(p, "file", "Defense witness list", names.length
      ? `The defense intends to call: ${names.join("; ")}.\n\nServed on the People under Penal Code 1054.3, with the witnesses' relevant statements.`
      : "The defense does not intend to call witnesses. It will hold the People to their burden of proof beyond a reasonable doubt.");
    after(); save(); rerender(); window.scrollTo(0, 0);
  };
  refresh();
  const others = c.characters.filter((x) => x.side !== "prosecution" && x.id !== c.clientId && !elig.includes(x) && (!x.hidden || (p.contacts ?? []).includes(x.id)));
  return h("div", { class: "stack" },
    h("div", { class: "section-title" }, "Defense witness list"),
    h("p", null, `Before trial you tell the People who you'll call: they get the names and what the witnesses told you (Penal Code 1054.3), so they can prepare their cross. You can list up to ${MAX_DEFENSE_WITNESSES}. Only people you've interviewed.`),
    h("div", null, elig.map(row)),
    others.length ? h("p", { class: "muted small" }, `Not interviewed, so you can't call them: ${others.map((x) => x.name).join(", ")}.`) : null,
    h("div", { class: "row" }, h("span", { class: "spacer" }), count),
    fileBtn);
}

export function verdictView() {
  const c = cf(), p = pr!, r = p.result!;
  const won = r.outcome === "acquittal" || (r.outcome === "plea" && r.fee >= 0 && (c.pleaTiers[p.offerTier ?? 0]?.rating ?? 0) >= 2) || r.outcome === "lesser";
  const narr = h("div", { class: "margin" });
  const existing = p.docs.find((d) => d.kind === "note" && d.title === "Epilogue");
  if (existing) narr.textContent = existing.body;
  else { narr.classList.add("thinking"); narr.textContent = ""; }
  return h("div", { class: "stack" },
    h("div", { class: "paper" }, h("span", { class: "stamp inline" }, outcomeLabel(r.outcome).toUpperCase()), h("h3", null, r.outcome === "plea" ? "Plea entered" : "Verdict"), h("div", { class: "typed" }, r.text), narr),
    h("div", { class: "frame" },
      h("div", { class: "row" }, h("span", null, "Outcome bonus"), h("span", { class: "spacer" }), h("b", null, dollars(r.fee))),
      h("div", { class: "row" }, h("span", null, "Reputation"), h("span", { class: "spacer" }), h("b", null, `${r.rep >= 0 ? "+" : ""}${r.rep}`)),
      h("div", { class: "row" }, h("span", null, "Prosecution's case at the end"), h("span", { class: "spacer" }), h("b", null, `${caseStrength(c, p)} (started ${startingStrength(c)})`))),
    p.closingReview ? commentaryPanel(p.closingReview, "closing") : null,
    h("p", { class: "muted small" }, won ? "Not every win is a walk-out. This one counts." : "Some files close badly. The city doesn't care, and tomorrow there'll be another."),
    h("button", { onclick: () => { closeCase(c, p, career!); save(); setPr(null); go("office"); } }, "Close the file"));
}
