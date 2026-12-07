// Conversations: interviews, and both sides' examinations on the stand (D29, D30).
import { addDoc, addLine, earlierTalks, takeUnfiled, scoreCross, scoreDirect, showToCharacter, startConversation, needsSubpoena, prosecutionCross, waiveCross } from "../engine/game";
import { SKILL_INFO } from "../engine/rules";
import { SKILLS, type Review, type CaseFile, type Conversation, type Line, type Skill } from "../engine/types";
import { characterTurn, summarizeTalk, cleanReply, evaluate, innerVoice, isLeading, peopleCross, peopleDirect, type Exchange } from "../harness/director";
import { diceLine, h, portrait, richText, showDice, toast } from "./kit";
import { rerender, agent, career, pr, cf, attitudeWord, agentErrorText } from "./state";
import { save } from "./flow";
import { signed, checkBluffs, critiqueText, commentaryPanel } from "./argue";
import { sheet, pickEvidence } from "./sheets";

export function talk(charId: string, context: Conversation["context"]) {
  const c = cf(), p = pr!;
  // Resume an open intake chat, and a witness's one appearance on the stand, instead of starting anew.
  let conv = context === "intake" || context === "cross" || context === "direct"
    ? p.conversations.find((x) => x.characterId === charId && x.context === context) : undefined;
  if (!conv) {
    const r = startConversation(c, p, charId, context);
    if (typeof r === "string") { toast(r); return; }
    conv = r;
    save();
  }
  openConversation(conv);
}

/** While a reply streams, close a dangling *action* so it shows in italics instead of a bare asterisk. */
export function streamingText(t: string) {
  if ((t.match(/\*/g)?.length ?? 0) % 2 === 0) return t;
  return t.endsWith("*") ? t.slice(0, -1) : `${t}*`;
}

export function lineEl(c: CaseFile, l: Line): HTMLElement {
  const sp = l.speaker;
  if (sp.kind === "player") return h("div", { class: "line player" }, h("div", { class: "who" }, career!.name), h("div", { class: "txt" }, l.text));
  if (sp.kind === "counsel") return h("div", { class: "line counsel" }, h("div", { class: "who" }, c.prosecutor.name), h("div", { class: "txt" }, l.text));
  if (sp.kind === "character") { const ch = c.characters.find((x) => x.id === sp.id); return h("div", { class: "line" }, h("div", { class: "who" }, ch?.name ?? "?"), h("div", { class: "txt" }, richText(l.text))); }
  if (sp.kind === "voice") return h("div", { class: "line voice", style: { color: SKILL_INFO[sp.skill].color } }, h("div", { class: "who" }, SKILL_INFO[sp.skill].name), h("div", { class: "txt" }, l.text));
  const cls = l.text.startsWith("New finding") || l.text.startsWith("On the record") || l.text.startsWith("The jury heard") ? "good"
    : l.text.startsWith("Hurts your client") || l.text.startsWith("Objection") ? "bad" : "";
  return h("div", { class: `line system ${cls}` }, l.text);
}

/** A finding written as a private note ("admits to you") reads as an admission once it's said in court. */
export const inCourtText = (t: string) => t.replace(/\b(admits|admitted|tells|told) to you\b/g, "$1");

export const transcriptText = (c: CaseFile, lines: Line[]) => lines.map((l) =>
  l.speaker.kind === "player" ? `DEFENSE (${career!.name}): ${l.text}`
  : l.speaker.kind === "counsel" ? `PEOPLE (${c.prosecutor.name}): ${l.text}`
  : l.speaker.kind === "character" ? `${(c.characters.find((x) => x.id === (l.speaker as { id: string }).id)?.name ?? "WITNESS").toUpperCase()}: ${l.text}`
  : l.speaker.kind === "system" ? `[${l.text}]` : "").filter(Boolean).join("\n");

export function openConversation(conv: Conversation) {
  const c = cf(), p = pr!;
  const ch = c.characters.find((x) => x.id === conv.characterId)!;
  const onCross = conv.context === "cross", onDirect = conv.context === "direct";
  const inCourt = onCross || onDirect;
  if (inCourt) delete conv.questionsLeft; // examinations have no limit (D35), even in older saves
  const finished = () => (onCross && p.crossDone.includes(ch.id)) || (onDirect && !!p.testimony?.[ch.id]?.done);
  const host = document.getElementById("overlay")!;
  const lines = h("div", { class: "lines", "aria-live": "polite" });
  const quick = h("div", { class: "quick" });
  const ta = h("textarea", { rows: "2", placeholder: onDirect ? "Your question (open: what, when, how...)" : onCross ? "Your question" : `Say something to ${ch.name.split(" ")[0]}`, "aria-label": "Your line" }) as HTMLTextAreaElement;
  const send = h("button", { class: "small" }, inCourt ? "Ask" : "Say it") as HTMLButtonElement;
  const qLeft = h("span", { class: "muted small" });
  const att = h("span", { class: "meta" });
  // Keep the newest line in view, also when the header or composer changes height.
  const scroll = () => requestAnimationFrame(() => { lines.scrollTop = lines.scrollHeight; });
  const updateHead = () => {
    att.textContent = `${onDirect && ch.id === c.clientId ? "your client" : ch.role} · ${attitudeWord(p.attitudes[ch.id] ?? 0)}`;
    qLeft.textContent = finished() ? "Stepped down" : "";
    if (leaveEl && onCross && !finished()) leaveEl.textContent = conv.lines.some((l) => l.speaker.kind === "player") ? "No further questions" : "No questions";
    scroll();
  };
  const sys = (text: string) => { addLine(conv, { kind: "system" }, text); lines.append(lineEl(c, conv.lines[conv.lines.length - 1])); scroll(); };
  const lock = () => { ta.disabled = true; send.disabled = true; showBtn.disabled = true; };

  let leaveEl: HTMLButtonElement | null = null;
  let busy = false;
  const close = async () => {
    if (busy) return;
    host.innerHTML = "";
    const asked = conv.lines.some((l) => l.speaker.kind === "player");
    if (onCross && asked && !p.crossDone.includes(ch.id)) {
      p.crossDone.push(ch.id);
      save(); rerender();
      const body = h("div", { class: "stack" }, h("p", { class: "thinking" }, "The jury takes in the cross-examination"));
      sheet(h("h2", null, `Your cross of ${ch.name}`), body);
      const record = transcriptText(c, conv.lines);
      const objections = h("div");
      const raw = await evaluate(agent, c, p, "cross", `Cross-examination of prosecution witness ${ch.name}. Score how well the questions exposed weaknesses, contradictions or bias.`, record);
      body.replaceChildren(objections); // the People's objections and your answer show here (D34)
      const sc = await checkBluffs(raw, "cross", objections);
      sc.effect = scoreCross(p, sc.score);
      addDoc(p, "note", `Cross-examination of ${ch.name}`, `${record}\n\n— Commentary —\n${critiqueText(sc)}`);
      save(); rerender();
      body.replaceChildren(objections, commentaryPanel(sc, "cross"));
      return;
    }
    if (onCross && !asked && conv.lines.some((l) => l.speaker.kind === "counsel") && !p.crossDone.includes(ch.id)) {
      // "No questions, Your Honor": the People's direct has played, and the defense waives cross (D36, #5).
      waiveCross(p, ch.id);
      save(); rerender();
      return;
    }
    if (onDirect && asked && !p.testimony?.[ch.id]?.done) {
      await finishTestimony(conv);
      return;
    }
    if (!inCourt) fileTalk(conv);
    save(); rerender();
  };

  const say = async (textIn?: string) => {
    const text = (textIn ?? ta.value).trim();
    if (!text || busy || finished()) return;
    busy = true; send.disabled = true; ta.value = ""; quick.replaceChildren();
    lines.append(lineEl(c, { speaker: { kind: "player" }, text, at: Date.now() }));
    scroll();
    if (onDirect && !/^\*[^*]+\*$/.test(text)) {
      // EC 767: no leading your own witness. The People object; the judge rules, with the testimony
      // so far in view (D38). Showing an exhibit (an *action*) is never a question.
      const wait = h("div", { class: "line system thinking" }, "");
      lines.append(wait); scroll();
      const earlier = conv.lines.filter((l) => l.speaker.kind !== "system").slice(-8)
        .map((l) => `${l.speaker.kind === "player" ? "Q" : "A"}: ${l.text}`).join("\n");
      const lead = await isLeading(agent, text, earlier);
      wait.remove();
      if (lead.leading) {
        const hostile = (p.attitudes[ch.id] ?? 0) < 0 && ch.id !== c.clientId;
        addLine(conv, { kind: "player" }, text);
        if (hostile) {
          sys(`Objection, Your Honor: leading. ${c.judge.name}: "Overruled. The witness is plainly hostile; counsel may lead." (EC 767 lets the court allow leading questions when the interests of justice require it.)`);
        } else {
          sys(`Objection, Your Honor: leading. ${c.judge.name}: "Sustained. Rephrase, counsel."${lead.why ? ` ${lead.why.replace(/\.?$/, ".")}` : ""}${lead.rephrase ? ` Try asking it openly: "${lead.rephrase.replace(/^"|"$/g, "")}"` : ""}`);
          save(); busy = false; send.disabled = false; updateHead();
          return;
        }
      }
    }
    const replyTxt = h("div", { class: "txt typing" });
    const reply = h("div", { class: "line" }, h("div", { class: "who" }, ch.name), replyTxt);
    lines.append(reply); scroll();
    // Findings and record notes land after the reply, in the order they happened: the character
    // says it first, then the note appears. Dice rolls show before the reply, as they decide it.
    const after: string[] = [];
    const flushAfter = () => {
      for (const t of after.splice(0)) { addLine(conv, { kind: "system" }, t); lines.append(lineEl(c, conv.lines[conv.lines.length - 1])); }
      scroll();
    };
    try {
      await characterTurn(agent, c, p, career!, conv, text,
        (t) => { replyTxt.replaceChildren(richText(streamingText(cleanReply(t)))); scroll(); },
        (e) => {
          if (e.kind === "fact" && e.isNew) {
            if (e.dice) reply.before(diceLine(e.dice));
            after.push(`${e.fact.helpsDefense ? "New finding" : "Hurts your client"}: ${e.fact.text}`);
          } else if (e.kind === "refused" && e.dice) reply.before(diceLine(e.dice));
          else if (e.kind === "admitted") after.push(`The jury heard it: ${e.fact.text}`);
          else if (e.kind === "harm") after.push(`Hurts your client, now in front of the jury: ${inCourtText(e.fact.text)}`);
          else if (e.kind === "attitude") { updateHead(); }
          else if (e.kind === "statement") after.push(`On the record: ${e.text}`);
          else if (e.kind === "choices") quick.replaceChildren(...e.options.map((o) => h("button", { class: "ghost small", onclick: () => say(o) }, o)));
        });
      const last = conv.lines.filter((l) => l.speaker.kind === "character").pop();
      replyTxt.classList.remove("typing");
      if (last) replyTxt.replaceChildren(richText(last.text));
      flushAfter();
      save();
      if (!inCourt) maybeVoice(conv, lines);
    } catch (e) {
      reply.remove();
      conv.lines.pop(); // drop the unanswered player line so the transcript stays honest
      flushAfter(); // a fact the engine already revealed stays revealed
      sys(agentErrorText(e));
      ta.value = text;
    }
    busy = false; send.disabled = false; updateHead();
  };
  send.addEventListener("click", () => say());
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); say(); } });

  const showBtn = h("button", { class: "ghost small", onclick: () => pickEvidence((item) => {
    showToCharacter(p, ch.id, item.id);
    const first = ch.name.split(" ")[0];
    say(item.label
      ? `*hands ${first} ${item.label}, ${item.title.toLowerCase()}, and puts it up for the jury: ${item.text}*`
      : inCourt
        ? `*shows ${first} the ${item.title.toLowerCase()}, without showing the jury: ${item.text}*`
        : `*shows ${first} the ${item.title.toLowerCase()}: ${item.text}*`);
  }, inCourt) }, "Show evidence") as HTMLButtonElement;
  const leave = h("button", { class: "ghost small", onclick: close }, finished() ? "Back to court" : onDirect ? "Nothing further" : onCross ? "No questions" : "Leave") as HTMLButtonElement;
  leaveEl = leave;

  host.innerHTML = "";
  host.appendChild(h("div", { class: "convo", role: "dialog", "aria-label": `${inCourt ? "On the stand" : "Talking to"}: ${ch.name}` },
    h("div", { class: "convo-head" }, portrait(ch.portraitSeed, ch.name), h("div", null, h("b", null, ch.name), att, h("div", null, qLeft)), leave),
    lines,
    h("div", { class: "composer" }, quick, ta, h("div", { class: "row" }, showBtn, h("span", { class: "spacer" }), send))));
  const before = inCourt ? [] : earlierTalks(p, ch.id, conv.id);
  if (before.length) {
    lines.append(h("details", { class: "earlier" },
      h("summary", null, `Earlier conversations with ${ch.name.split(" ")[0]} (${before.length})`),
      before.map((t, i) => h("div", { class: "earlier-talk" },
        h("div", { class: "section-title" }, `${t.context === "intake" ? "Intake" : "Interview"} ${i + 1}`),
        t.lines.filter((l) => l.speaker.kind !== "voice").map((l) => lineEl(c, l))))));
  }
  conv.lines.forEach((l) => lines.append(lineEl(c, l)));
  updateHead();
  if (finished()) lock();
  else if (!conv.lines.length) {
    if (onDirect) {
      sys(`${c.judge.name}: "Call your next witness, counsel." "The defense calls ${ch.name}." ${ch.name} is sworn in${needsSubpoena(c, p, ch.id) ? ", here under subpoena and not hiding it" : ""}.`);
    } else if (onCross) {
      // The People examine their own witness first; the player reads it, then crosses.
      lock(); busy = true;
      sys(`The People call ${ch.name}. ${ch.name} is sworn in. Direct examination by ${c.prosecutor.name}:`);
      const wait = h("div", { class: "line system thinking" }, "");
      lines.append(wait); scroll();
      peopleDirect(agent, c, p, ch.id).then(async (ex: Exchange[]) => {
        wait.remove();
        for (const e of ex) {
          addLine(conv, { kind: "counsel" }, e.q); lines.append(lineEl(c, conv.lines[conv.lines.length - 1]));
          addLine(conv, { kind: "character", id: ch.id }, e.a); lines.append(lineEl(c, conv.lines[conv.lines.length - 1]));
          scroll();
          await new Promise((r) => setTimeout(r, 350));
        }
        addDoc(p, "note", `Direct examination of ${ch.name} (the People)`, transcriptText(c, conv.lines));
        sys(`"Nothing further." ${c.judge.name}: "Your witness, counsel."`);
        save();
        busy = false; ta.disabled = false; send.disabled = false; showBtn.disabled = false;
      });
    } else {
      sys(conv.context === "intake" ? `${ch.name} sits across your desk, coat still wet from the rain.` : greeting(ch.name, p.attitudes[ch.id] ?? 0, before.length > 0));
    }
  }
  scroll();
}

/** How someone greets the lawyer, by how they feel about them and whether they've met before. */
function greeting(name: string, attitude: number, met: boolean) {
  const first = name.split(" ")[0];
  if (!met) return attitude < 0 ? `You find ${name}. They don't look thrilled to see you.`
    : attitude > 0 ? `You find ${name}. They seem willing to talk.` : `You find ${name}. They wait to hear what you want.`;
  return attitude <= -2 ? `${first} sees you coming and doesn't bother hiding it: you again.`
    : attitude < 0 ? `${first} remembers you, and it shows. Guarded.`
    : attitude === 0 ? `${first} recognizes you. Same as last time: careful, but listening.`
    : attitude === 1 ? `${first} recognizes you and nods. A little easier than before.`
    : `${first} looks glad to see you again.`;
}

/**
 * Leaving an interview: file the new part of the transcript to Documents, then write the
 * character's memory of the talk for next time (D32). Runs from the leave handler, not a render.
 */
function fileTalk(conv: Conversation) {
  const c = cf(), p = pr!;
  const ch = c.characters.find((x) => x.id === conv.characterId)!;
  const fresh = takeUnfiled(conv);
  if (!fresh.some((l) => l.speaker.kind === "player")) return;
  const n = p.docs.filter((d) => d.title.startsWith(`${conv.context === "intake" ? "Intake" : "Interview"}: ${ch.name}`)).length;
  addDoc(p, "note", `${conv.context === "intake" ? "Intake" : "Interview"}: ${ch.name}${n ? ` (part ${n + 1})` : ""}`, transcriptText(c, fresh));
  void summarizeTalk(agent, c, career!, conv).then((m) => { if (m && pr === p) { conv.summary = m; save(); } });
}

/** After the defense's direct: score it, let the People cross (the engine decides what lands), show it all. */
export async function finishTestimony(conv: Conversation) {
  const c = cf(), p = pr!;
  const ch = c.characters.find((x) => x.id === conv.characterId)!;
  const body = h("div", { class: "stack" }, h("p", { class: "thinking" }, "The jury weighs the testimony"));
  sheet(h("h2", null, `${ch.name} on the stand`), body);
  const direct = transcriptText(c, conv.lines);
  const sc = await evaluate(agent, c, p, "direct",
    `Defense direct examination of its own witness ${ch.name}${ch.id === c.clientId ? " (the defendant)" : ""}. Score how well open, non-leading questions drew out testimony that helps the defense, in a way a jury can follow and believe. Questions the judge sustained a leading objection to count against it.`, direct);
  const review: Review = { ...sc, effect: scoreDirect(p, ch.id, sc.score) };
  const plan = prosecutionCross(c, p, ch.id);
  save();
  if (plan.dice) await showDice(plan.dice, plan.impeached ? `${c.prosecutor.name} lands it. ${ch.name} is shaken, and the jury sees it.` : `${ch.name} holds up under cross.`);
  body.replaceChildren(h("p", { class: "thinking" }, `Cross-examination by ${c.prosecutor.name}`));
  const ex = await peopleCross(agent, c, p, ch.id, plan, direct);
  const start = conv.lines.length;
  addLine(conv, { kind: "system" }, `Cross-examination by ${c.prosecutor.name}:`);
  for (const e of ex) { addLine(conv, { kind: "counsel" }, e.q); addLine(conv, { kind: "character", id: ch.id }, e.a); }
  for (const f of plan.harmful) addLine(conv, { kind: "system" }, `Hurts your client, now in front of the jury: ${inCourtText(f.text)}`);
  if (plan.weakness) addLine(conv, { kind: "system" }, plan.impeached ? `${ch.name}'s credibility took a hit: the jury will discount part of the testimony.` : `${ch.name} held up: the testimony stands.`);
  addLine(conv, { kind: "system" }, `${ch.name} steps down.`);
  const t = p.testimony?.[ch.id];
  addDoc(p, "note", `Testimony of ${ch.name} (defense witness)`, `${transcriptText(c, conv.lines)}\n\n— Commentary —\n${critiqueText(sc)}`);
  save(); rerender();
  const moved = t ? t.shift : 0;
  body.replaceChildren(
    h("div", { class: "section-title", style: { margin: 0 } }, "Cross-examination by the People"),
    h("div", { class: "lines static" }, conv.lines.slice(start + 1).map((l) => lineEl(c, l))),
    h("div", { class: "frame" }, h("div", { class: "effect-line" },
      `Net effect of this witness on the prosecution's case: ${signed(moved)}${plan.impeached ? ", and the jury's mood −1" : ""}.`)),
    commentaryPanel(review, "direct"));
}

let voiceTurn = 0;

export async function maybeVoice(conv: Conversation, lines: HTMLElement) {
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
