// Trial (witness list, opening, both cases, closing) and the verdict.
import { addDoc, brokenPromises, caseStrength, closeCase, rollVerdict, scoreClosing, scoreOpening, startingStrength, eligibleDefenseWitnesses, fileWitnessList, needsSubpoena, nextPeoplesWitness, exhibitCandidates, exhibitTitle, offerExhibit, motionTarget, trialRecord, exhibitsInEvidence, BAR_WORDS } from "../../engine/game";
import { EXHIBIT_BAR, MAX_DEFENSE_WITNESSES, MAX_EXHIBITS, MIN_WINNING_SCORE } from "../../engine/rules";
import { type Review, type CaseFile, type Fact } from "../../engine/types";
import { evaluate, narrateRuling, promisesKept } from "../../harness/director";
import { h, portrait, showDice, toast } from "../kit";
import { rerender, go, setPr, agent, career, pr, cf, cases, dollars } from "../state";
import { save } from "../flow";
import { outcomeLabel } from "./office";
import { assessBlock, composer, checkBluffs, critiqueText, commentaryPanel } from "../argue";
import { midSentence } from "../words";
import { talk } from "../conversation";

export function trialView() {
  const c = cf(), p = pr!;
  const step = p.trialStep ?? "opening";
  if (step === "list") return witnessListView(() => { p.trialStep = "opening"; });
  if (step === "deliberation") {
    // Resumed after a reload: the closing is in and its effects are saved (L34).
    const out = h("div", { class: "stack" });
    out.append(h("p", null, "Your closing is in. The jury has the case."),
      h("button", { class: "wide", onclick: () => deliberate(out) }, "The jury retires to deliberate"));
    return out;
  }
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
            h("p", { class: "small muted", style: { margin: 0 } }, `${c.prosecutor.name} examines first. Then you cross-examine, or tell the court you have no questions.`),
            h("button", { class: "wide", onclick: () => talk(next.id, "cross") }, "To the stand"))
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
      exhibitsView(),
      h("button", { class: "wide", style: { marginTop: "22px" }, onclick: () => { p.trialStep = "closing"; save(); rerender(); window.scrollTo(0, 0); } }, "The defense rests: closing argument"));
  }
  return h("div", { class: "stack" },
    h("p", null, "Last word before the jury retires. This argument counts double. Argue from what the jury heard: anything else in your file draws an objection (CALCRIM 222)."),
    recordView(),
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
      }
      const sc = await checkBluffs(rawClosing, "closing", hearing);
      sc.effect = scoreClosing(p, sc.score);
      addDoc(p, "note", "Defense closing argument", `${text}\n\n— Commentary —\n${critiqueText(sc)}`);
      p.closingReview = sc;
      // One save for the whole closing: its effects and the move to deliberation land together, so
      // a reload resumes with the jury out, never with the closing open again (L34).
      p.trialStep = "deliberation";
      save();
      if (hearing.childElementCount) {
        // Let the player read what happened before the verdict replaces the screen.
        await new Promise<void>((done) => hearing.append(h("button", { class: "wide", onclick: () => done() }, "The jury retires to deliberate")));
      }
      await deliberate(out);
    }));
}

/** Deliberations under way, by case: starting one again joins it instead of rolling twice (L37). */
const deliberations = new Map<string, Promise<void>>();

/** The jury deliberates and returns: one roll of the player's. */
function deliberate(out: HTMLElement) {
  const p = pr!;
  out.replaceChildren(h("p", { class: "thinking" }, "The jury retires to deliberate"));
  let run = deliberations.get(p.caseId);
  if (!run) {
    run = juryOut(p).finally(() => deliberations.delete(p.caseId));
    deliberations.set(p.caseId, run);
  }
  return run.then(() => { rerender(); window.scrollTo(0, 0); });
}

async function juryOut(p: NonNullable<typeof pr>) {
  if (p.result) return; // already decided
  await new Promise((r) => setTimeout(r, 1200));
  const { dice, result } = rollVerdict(cases[p.caseId], p, career!);
  if (!dice) return; // decided while the jury was out
  addDoc(p, "verdict", "Verdict", result.text);
  if (pr === p) save(); // the verdict and its document together
  await showDice(dice, `The jury returns: ${outcomeLabel(result.outcome).toLowerCase()}.`);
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
  const exPicked = new Set<string>(p.exhibits ?? []);
  const cands = exhibitCandidates(c, p);
  const exRow = (f: Fact) => {
    const btn = h("button", { class: "small ghost", "aria-pressed": "false" }) as HTMLButtonElement;
    const paint = () => { const on = exPicked.has(f.id); btn.textContent = on ? "Listed" : "List"; btn.className = on ? "small" : "small ghost"; btn.setAttribute("aria-pressed", String(on)); };
    btn.onclick = () => {
      if (exPicked.has(f.id)) exPicked.delete(f.id);
      else if (exPicked.size >= MAX_EXHIBITS) { toast(`At most ${MAX_EXHIBITS} exhibits.`); return; }
      else exPicked.add(f.id);
      paint();
    };
    paint();
    return h("div", { class: "item nopic" }, h("div", null, h("b", null, exhibitTitle(f)), h("div", { class: "small muted" }, f.text)), btn);
  };
  fileBtn.onclick = () => {
    const err = fileWitnessList(c, p, [...picked], [...exPicked]);
    if (err) { toast(err); return; }
    const names = [...picked].map((id) => c.characters.find((x) => x.id === id)!.name);
    const exNames = [...exPicked].map((id) => exhibitTitle(c.facts.find((f) => f.id === id)!));
    addDoc(p, "file", "Defense witness and exhibit list", [
      names.length ? `The defense intends to call: ${names.join("; ")}.` : "The defense does not intend to call witnesses.",
      exNames.length ? `The defense intends to offer: ${exNames.join("; ")}, each produced under subpoena with the custodian's affidavit (Evidence Code 1561).` : "",
      "Served on the People under Penal Code 1054.3.",
    ].filter(Boolean).join("\n\n"));
    after(); save(); rerender(); window.scrollTo(0, 0);
  };
  refresh();
  const others = c.characters.filter((x) => x.side !== "prosecution" && x.id !== c.clientId && !elig.includes(x) && (!x.hidden || (p.contacts ?? []).includes(x.id)));
  return h("div", { class: "stack" },
    h("div", { class: "section-title" }, "Defense witness list"),
    h("p", null, `Before trial you tell the People who you'll call: they get the names and what the witnesses told you (Penal Code 1054.3), so they can prepare their cross. You can list up to ${MAX_DEFENSE_WITNESSES}. Only people you've interviewed.`),
    h("div", null, elig.map(row)),
    others.length ? h("p", { class: "muted small" }, `Not interviewed, so you can't call them: ${others.map((x) => x.name).join(", ")}.`) : null,
    h("div", { class: "section-title" }, "Exhibits"),
    h("p", null, cands.length
      ? `Records you found in discovery. To show them to the jury you offer them at trial; a custodian's sworn affidavit lays the foundation, so no witness is needed (Evidence Code 1561, 1562). List up to ${MAX_EXHIBITS}: anything not listed now can't be offered.`
      : "No records to offer. Findings from records (an employment file, a maintenance log, a scene inspection) can be offered as exhibits; what people know has to come from them on the stand."),
    h("div", null, cands.map(exRow)),
    h("div", { class: "row" }, h("span", { class: "spacer" }), count),
    fileBtn);
}

/** Offer each listed exhibit: say why it comes in, the judge rules on one roll (D39). */
function exhibitsView() {
  const c = cf(), p = pr!;
  const ex = (p.exhibits ?? []).map((id) => c.facts.find((f) => f.id === id)!).filter(Boolean);
  if (!ex.length) return null;
  const ruled = p.exhibitRulings ?? {};
  return h("div", { class: "stack", style: { marginTop: "18px" } },
    h("div", { class: "section-title" }, "defense exhibits"),
    h("p", { class: "small" }, "Each record comes in on its custodian's sworn affidavit, with no witness (Evidence Code 1561, 1562). Tell the judge in plain words what it proves and why the law lets it in. One roll decides."),
    ex.map((f) => ruled[f.id] !== undefined
      ? h("div", { class: "paper" }, h("span", { class: "stamp inline" }, ruled[f.id] ? "ADMITTED" : "EXCLUDED"),
          h("h3", null, ruled[f.id] ? `${exhibitsInEvidence(c, p).find((x) => x.id === f.id)?.label}: ${exhibitTitle(f)}` : exhibitTitle(f)), h("div", { class: "typed" }, f.text))
      : h("div", { class: "frame stack" },
          h("div", null, h("b", null, exhibitTitle(f)), h("div", { class: "small muted" }, f.text)),
          composer("Why should the court admit it?", "Offer it", (text, out) => offerExhibitHearing(f, text, out)))));
}

async function offerExhibitHearing(f: Fact, text: string, out: HTMLElement) {
  const c = cf(), p = pr!;
  const title = exhibitTitle(f);
  out.replaceChildren(h("p", { class: "thinking" }, `${c.judge.name} looks over the records`));
  const sc = await evaluate(agent, c, p, "exhibit", `The defense offers into evidence: ${title}. What the records show: ${f.text}`, text);
  const hearing = h("div", { class: "stack" });
  out.replaceChildren(hearing);
  const sc2 = await checkBluffs(sc, "exhibit", hearing);
  const precedent = career!.skills.precedent;
  const need = Math.max(2, Math.min(20, motionTarget(p, career!, EXHIBIT_BAR, sc2.score) - precedent));
  const canWin = sc2.score >= MIN_WINNING_SCORE;
  hearing.prepend(assessBlock(`Offer of ${title.toLowerCase()}`, BAR_WORDS[EXHIBIT_BAR], EXHIBIT_BAR, sc2.score, need, canWin,
    "The law's demand for a relevant record that comes with its custodian's affidavit."));
  sc2.effectNote = canWin ? `Your argument (${sc2.score}/5) against the legal bar (${EXHIBIT_BAR}/5): you needed ${need} or better on the d20.` : "Too weak to win, whatever the die says.";
  const dice = offerExhibit(c, p, career!, f.id, sc2.score);
  if (typeof dice === "string") { toast(dice); return; }
  save();
  const nar = narrateRuling(agent, c, { id: `exhibit_${f.id}`, name: `Offer of ${title.toLowerCase()}`, summary: `admit records showing: ${f.text}`, rule: "EC 1271 / 1561", difficulty: 0, supportedBy: [], effects: [] }, text, dice.success);
  const wait = h("p", { class: "thinking" }, `${c.judge.name} rules`);
  hearing.append(wait);
  await new Promise((r) => setTimeout(r, 1400)); // a beat to read the numbers
  await showDice(dice);
  const n = await nar;
  wait.remove();
  const ruling = `${c.prosecutor.name}: ${n.prosecutor}\n\n${c.judge.name}: ${n.judge}\n\n${dice.success ? `ADMITTED as ${exhibitsInEvidence(c, p).find((x) => x.id === f.id)?.label ?? "a defense exhibit"}. The jury will see it. Put it in front of a witness with Show evidence, and argue from it in closing.` : "EXCLUDED. The jury won't see it, and you can't argue from it."}`;
  addDoc(p, "file", `Exhibit ruling: ${title}`, `${text}\n\n${ruling}\n\n— Commentary —\n${critiqueText(sc2)}`);
  save();
  hearing.append(h("div", { class: "paper" }, h("span", { class: "stamp inline" }, dice.success ? "ADMITTED" : "EXCLUDED"), h("h3", null, "Ruling"), h("div", { class: "typed" }, ruling)),
    commentaryPanel(sc2, "exhibit"),
    h("button", { class: "small", onclick: () => rerender() }, "Back to the defense case"));
}

/** What the jury heard, and what's in the file but never came in (D39). */
function recordView() {
  const { inEvidence, notInEvidence } = trialRecord(cf(), pr!);
  const list = (items: typeof inEvidence) => items.map((b) => h("li", null, h("b", null, `${b.title}: `), b.text));
  return h("details", { class: "frame" },
    h("summary", null, `The trial record: ${inEvidence.length} in evidence, ${notInEvidence.length} never put before the jury`),
    h("div", { class: "section-title" }, "In evidence"),
    h("ul", { class: "small" }, list(inEvidence)),
    notInEvidence.length ? h("div", { class: "section-title" }, "In your file, never put before the jury") : null,
    notInEvidence.length ? h("ul", { class: "small muted" }, list(notInEvidence)) : null);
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
