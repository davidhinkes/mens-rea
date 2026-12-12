// Pure game logic. The UI and the harness call these; nothing here talks to a model.
import { check, defaultRng, type Rng } from "./dice";
import { RELEASE_BAR, RELEASE_TRIES,
  ADMIT_STRENGTH, BACKSTORIES, COURT_REVEAL_STRENGTH, HARM_IN_COURT, IMPEACH_DC,
  MAX_DEFENSE_WITNESSES, MAX_OBJECTIONS, MIN_WINNING_SCORE, SCORE_MOD,
  MAX_EXHIBITS,
} from "./rules";
import type {
  BackstoryId, Career, CaseFile, CaseProgress, Conversation, DiceResult, Fact, Investigation, MotionDef,
  ClaimCheck, Effect, LegalDoc, Line, OutsideClaim, Phase, Skill, Testimony,
  Lead,
} from "./types";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
let docSeq = 0;
const now = () => Date.now();

// ---------- career ----------

export function newCareer(name: string, backstory: BackstoryId): Career {
  const b = BACKSTORIES[backstory];
  return {
    name: name.trim() || "Counselor",
    backstory,
    skills: { ...b.skills },
    reputation: b.reputation,
    money: b.money,
    board: [],
    closed: [],
    createdAt: now(),
  };
}

export function startAttitude(cf: CaseFile, career: Career, charId: string): number {
  const c = cf.characters.find((x) => x.id === charId);
  if (!c) return 0;
  let a = c.startAttitude;
  if (career.backstory === "local_kid") a += c.dockSide ? 2 : 1;
  if (career.backstory === "ex_cop" && c.dockSide) a -= 1;
  return clamp(a, -3, 3);
}

// ---------- case progress ----------

export function newProgress(cf: CaseFile, career: Career): CaseProgress {
  const attitudes: Record<string, number> = {};
  for (const c of cf.characters) attitudes[c.id] = startAttitude(cf, career, c.id);
  const pr: CaseProgress = {
    caseId: cf.id,
    phase: "intake",
    blocksLeft: cf.blocks,
    foundFacts: [],
    suppressed: [],
    chargeReduced: false,
    attitudes,
    checkedFacts: {},
    shown: {},
    leadsDone: [],
    motionsFiled: [],
    strengthShift: 0,
    juryMood: 0,
    closingMod: 0,
    conversations: [],
    docs: [],
    log: [],
    crossDone: [],
    contacts: [],
    investigations: [],
  };
  addDoc(pr, "file", `Prosecution file: ${cf.title}`, prosecutionFileText(cf));
  return pr;
}

export function prosecutionFileText(cf: CaseFile, pr?: CaseProgress): string {
  // After a granted suppression motion the People's file no longer carries that evidence (L40).
  const out = new Set(pr?.suppressed ?? []);
  const lines = [
    `CHARGE: ${cf.charge.name} (${cf.charge.code})`,
    cf.lesserCharge ? `LESSER INCLUDED: ${cf.lesserCharge.name} (${cf.lesserCharge.code})` : "",
    "",
    cf.setting,
    "",
    "EVIDENCE LIST",
    ...cf.evidence.map((e, i) => out.has(e.id) ? `${i + 1}. ${e.name}. SUPPRESSED by court order: inadmissible; the People may not use it or mention what it says.` : `${i + 1}. ${e.name}. ${e.description}`),
    "",
    "WITNESS LIST",
    ...cf.characters.filter((c) => !c.hidden && c.id !== cf.clientId).map((c) => `- ${c.name}, ${c.role}`),
  ];
  return lines.join("\n");
}

export function addDoc(pr: CaseProgress, kind: LegalDoc["kind"], title: string, body: string): LegalDoc {
  const d: LegalDoc = { id: `d${now().toString(36)}${(docSeq++).toString(36)}`, kind, title, body, at: now() };
  pr.docs.push(d);
  return d;
}

export function setPhase(pr: CaseProgress, phase: Phase) { pr.phase = phase; }

// ---------- strength ----------

export function evidenceWeight(cf: CaseFile, pr: CaseProgress, evId: string): number {
  const ev = cf.evidence.find((e) => e.id === evId);
  if (!ev || pr.suppressed.includes(evId)) return 0;
  const cuts = pr.foundFacts
    .map((id) => cf.facts.find((f) => f.id === id))
    .filter((f): f is Fact => !!f && f.helpsDefense && !!f.undercuts?.includes(evId)).length;
  return ev.weight / 2 ** Math.min(cuts, 2);
}

export function caseStrength(cf: CaseFile, pr: CaseProgress): number {
  let s = cf.evidence.reduce((sum, e) => sum + evidenceWeight(cf, pr, e.id), 0);
  // Damaging facts the defense learns don't change the prosecution's case: the DA doesn't know them.
  if (pr.chargeReduced) s -= 10;
  s += pr.strengthShift;
  return Math.round(clamp(s, 0, 100));
}

export const startingStrength = (cf: CaseFile) =>
  Math.round(clamp(cf.evidence.reduce((s, e) => s + e.weight, 0), 0, 100));

// ---------- facts ----------

export function factsKnownBy(cf: CaseFile, charId: string): Fact[] {
  return cf.facts.filter((f) => f.knownBy.includes(charId));
}

/** Record a fact as found. Returns true if it was new. */
export function findFact(cf: CaseFile, pr: CaseProgress, factId: string, inCourt = false): boolean {
  const f = cf.facts.find((x) => x.id === factId);
  if (!f || pr.foundFacts.includes(factId)) return false;
  pr.foundFacts.push(factId);
  if (inCourt && f.helpsDefense) pr.strengthShift -= COURT_REVEAL_STRENGTH;
  return true;
}

export interface RevealResult { ok: boolean; reason: string; dice?: DiceResult; fact?: Fact; isNew?: boolean; }

/** The engine's decision on a character's reveal_fact tool call. */
export function tryReveal(
  cf: CaseFile, pr: CaseProgress, career: Career, charId: string, factId: string,
  inCourt = false, rng: Rng = defaultRng,
): RevealResult {
  const f = cf.facts.find((x) => x.id === factId);
  if (!f) return { ok: false, reason: `No fact with id ${factId}.` };
  if (!f.knownBy.includes(charId)) return { ok: false, reason: "This character does not know that." };
  if (pr.foundFacts.includes(factId)) return { ok: true, reason: "Already on the lawyer's board; you may refer to it.", fact: f, isNew: false };
  const u = f.unlock;
  const open = () => { const isNew = findFact(cf, pr, factId, inCourt); return { ok: true, reason: "Revealed. Say it in your own words.", fact: f, isNew }; };
  if (!u || (u.attitude === undefined && !u.check && !u.shown?.length)) return open();
  const att = pr.attitudes[charId] ?? 0;
  if (u.attitude !== undefined && att >= u.attitude) return open();
  const shown = pr.shown[charId] ?? [];
  if (u.shown?.some((id) => shown.includes(id))) return open();
  if (u.check) {
    const key = `${charId}:${factId}:${pr.conversations.length}`;
    if (pr.checkedFacts[key]) return { ok: false, reason: `You've already shut down on this today. ${CLAM_UP}` };
    pr.checkedFacts[key] = true;
    const mods = [{ label: skillLabel(u.check.skill), value: career.skills[u.check.skill] }];
    if (u.check.skill === "empathy" || u.check.skill === "rhetoric") mods.push({ label: "Attitude", value: att });
    const dice = check(`${skillLabel(u.check.skill)}: draw it out`, u.check.dc, mods, rng);
    pr.log.push(dice);
    if (dice.success) { const r = open(); return { ...r, dice }; }
    return { ok: false, reason: `That didn't get through to you. ${CLAM_UP}`, dice };
  }
  return { ok: false, reason: `You don't want to talk about this with this lawyer, not now. ${CLAM_UP}` };
}

/**
 * How a witness holds back (L32): like a real person, never by coaching the lawyer. Players read
 * "ask me the proper way" as a legal procedure they were missing.
 */
export const CLAM_UP = "Do not reveal it. Clam up the way a real person would: change the subject, give a short non-answer, say you don't remember, get defensive or go quiet. Never say how the lawyer could get you to talk, or that there's a right way to ask.";

export function adjustAttitude(pr: CaseProgress, charId: string, delta: number): number {
  const d = clamp(Math.round(delta), -1, 1);
  pr.attitudes[charId] = clamp((pr.attitudes[charId] ?? 0) + d, -3, 3);
  return pr.attitudes[charId];
}

export function showToCharacter(pr: CaseProgress, charId: string, id: string) {
  const list = (pr.shown[charId] ??= []);
  if (!list.includes(id)) list.push(id);
}

/** Items the player can show or cite: evidence in the file plus facts they found. */
export function boardItems(cf: CaseFile, pr: CaseProgress) {
  return [
    ...cf.evidence.map((e) => ({ id: e.id, kind: "evidence" as const, title: e.name, text: e.description, weight: evidenceWeight(cf, pr, e.id), base: e.weight, suppressed: pr.suppressed.includes(e.id) })),
    ...pr.foundFacts.map((id) => cf.facts.find((f) => f.id === id)!).filter(Boolean).map((f) => ({ id: f.id, kind: "fact" as const, title: f.helpsDefense ? "Finding" : "Finding (hurts your client)", text: f.text, weight: 0, base: 0, suppressed: false })),
    ...(pr.statements ?? []).map((st) => ({ id: st.id, kind: "statement" as const, title: `Statement of ${cf.characters.find((c) => c.id === st.by)?.name ?? st.by}`, text: st.text, weight: 0, base: 0, suppressed: false })),
  ];
}

/** Record testimony a character just gave. Capped so a chatty witness can't flood the board. */
export function recordStatement(cf: CaseFile, pr: CaseProgress, charId: string, text: string, court = false): { ok: boolean; reason: string; id?: string } {
  const list = (pr.statements ??= []);
  const t = text.trim().replace(/\s+/g, " ").slice(0, 280);
  if (!cf.characters.some((c) => c.id === charId)) return { ok: false, reason: "Unknown character." };
  if (t.length < 12) return { ok: false, reason: "Too short to record." };
  // Interviews and the stand have separate caps: what a witness said in court is in evidence (D39).
  if (list.filter((s) => s.by === charId && !!s.court === court).length >= 6) return { ok: false, reason: "Enough has been noted from this witness." };
  if (list.some((s) => s.by === charId && !!s.court === court && s.text.toLowerCase() === t.toLowerCase())) return { ok: false, reason: "Already noted." };
  const id = `st_${charId}_${list.length + 1}`;
  list.push({ id, by: charId, text: t, at: now(), ...(court ? { court: true } : {}) });
  return { ok: true, reason: "Noted on the lawyer's board.", id };
}

/**
 * The trial record (D39): what the jury actually heard. The People's evidence that wasn't
 * suppressed, defense facts that came out on the stand or in an admitted exhibit, and the
 * transcript of what witnesses said in court. A closing argument may only argue from this (CALCRIM 222); the rest of
 * the lawyer's file was never put before the jury.
 */
export function trialRecord(cf: CaseFile, pr: CaseProgress) {
  // Helpful facts that came in, and damaging ones the People drew out on the stand (the jury heard those too).
  const admitted = new Set([...(pr.admitted ?? []), ...Object.values(pr.testimony ?? {}).flatMap((t) => t.harmful)]);
  // What a witness said on the stand comes from the transcript (L41), never from an agent's summary
  // of it, which can carry interview details the jury never heard (L46). Older saves may hold such
  // summaries: they're left out of the record, as the transcript already covers that testimony.
  const court = new Set((pr.statements ?? []).filter((s) => s.court).map((s) => s.id));
  const all = [...boardItems(cf, pr).filter((b) => !b.suppressed && !court.has(b.id)), ...courtTestimony(cf, pr)];
  const inEvidence = (b: (typeof all)[number]) => b.kind === "evidence" || b.kind === "testimony" || (b.kind === "fact" && admitted.has(b.id));
  return { inEvidence: all.filter(inEvidence), notInEvidence: all.filter((b) => !inEvidence(b)) };
}

/**
 * Everything each witness said on the stand, on direct and on cross, from the transcript (L41).
 * The jury heard all of it, whether or not the witness's agent called record_statement.
 */
export function courtTestimony(cf: CaseFile, pr: CaseProgress) {
  const byWitness = new Map<string, string[]>();
  for (const conv of pr.conversations) {
    if (conv.context !== "cross" && conv.context !== "direct") continue;
    const name = nameOf(cf, conv.characterId);
    const qa = byWitness.get(conv.characterId) ?? [];
    for (const l of conv.lines) {
      const who = l.speaker.kind === "character" ? name : l.speaker.kind === "counsel" ? "Q (the People)" : l.speaker.kind === "player" ? "Q (the defense)" : "";
      if (who && l.text.trim()) qa.push(`${who}: ${l.text.trim()}`);
    }
    byWitness.set(conv.characterId, qa);
  }
  return [...byWitness].filter(([, qa]) => qa.some((x) => !x.startsWith("Q ("))).map(([id, qa]) => ({
    id: `testimony_${id}`, kind: "testimony" as const, title: `Testimony of ${nameOf(cf, id)} on the stand`,
    text: clip(qa.join(" / "), 2400), weight: 0, base: 0, suppressed: false,
  }));
}

const nameOf = (cf: CaseFile, id: string) => cf.characters.find((c) => c.id === id)?.name ?? id;

/** Keep the end of a long transcript: the cross, where the defense scored its points, comes last. */
const clip = (t: string, n: number) => t.length <= n ? t : `… ${t.slice(t.length - n)}`;

/** Motions the court granted, with their orders, as the court's own record (L40). */
export function courtRulings(pr: CaseProgress): string[] {
  return pr.docs.filter((d) => d.kind === "ruling" && rulingGranted(d.body))
    .map((d) => `${d.title.replace(/^Ruling: /, "")}: GRANTED. ${d.body.split(/ORDER:\s*GRANTED\.?\s*/i)[1]?.trim() ?? ""}`.trim());
}

/** A helpful fact said on the stand, on direct or on cross: the jury heard it (D39). Once per fact. */
export function onTheRecord(pr: CaseProgress, factId: string, wasNew: boolean) {
  const list = (pr.admitted ??= []);
  if (list.includes(factId)) return false;
  list.push(factId);
  if (!wasNew) pr.strengthShift -= ADMIT_STRENGTH; // findFact already moved strength for a new one
  return true;
}

// ---------- exhibits (D39) ----------

/**
 * Findings that came from records rather than from a person's memory (a lead: an employment file,
 * a maintenance log, a scene inspection). These reach the jury as exhibits, on the custodian's
 * sworn affidavit (EC 1561, 1562), without a live witness.
 */
export function exhibitCandidates(cf: CaseFile, pr: CaseProgress): Fact[] {
  // Helpful or not: the lawyer reviews what came back and decides what to list (D44).
  return pr.foundFacts.map((id) => cf.facts.find((f) => f.id === id)!)
    .filter((f) => f && f.knownBy.some((k) => k.startsWith("lead:")));
}

/**
 * Listed exhibits come into evidence (D44): records released under subpoena or found in discovery
 * are admitted on the custodian's affidavit, with no offer hearing. Idempotent, and an exhibit the
 * court already excluded (an older save) stays excluded.
 */
export function admitExhibits(pr: CaseProgress, cf?: CaseFile): string[] {
  const ruled = (pr.exhibitRulings ??= {});
  const now = (pr.exhibits ?? []).filter((id) => ruled[id] === undefined);
  for (const id of now) {
    ruled[id] = true;
    const f = cf?.facts.find((x) => x.id === id);
    if (f && !f.helpsDefense) {
      // A record that hurts the client, listed anyway: the jury sees it (L4: strength goes up).
      const list = (pr.admitted ??= []);
      if (!list.includes(id)) { list.push(id); pr.strengthShift += ADMIT_STRENGTH; }
    } else onTheRecord(pr, id, false);
  }
  return now;
}

/**
 * Exhibits in evidence, as the court labels them (D40): the People's evidence by number (unless
 * suppressed), the defense's admitted records by letter, in the order they were admitted.
 */
export function exhibitsInEvidence(cf: CaseFile, pr: CaseProgress): { id: string; label: string; title: string; text: string }[] {
  const people = cf.evidence.map((e, i) => ({ e, i })).filter(({ e }) => !pr.suppressed.includes(e.id))
    .map(({ e, i }) => ({ id: e.id, label: `People's Exhibit ${i + 1}`, title: e.name, text: e.description }));
  const ruled = pr.exhibitRulings ?? {};
  const defense = (pr.exhibits ?? []).filter((id) => ruled[id]).map((id, i) => {
    const f = cf.facts.find((x) => x.id === id)!;
    return { id, label: `Defense Exhibit ${String.fromCharCode(65 + i)}`, title: exhibitTitle(f), text: f.text };
  });
  return [...people, ...defense];
}

/** A short caption for an exhibit, from the fact's topic ("Records on the guard's past"). */
export const exhibitTitle = (f: Fact) => `Records on ${f.topic || "the defense's finding"}`;

// ---------- conversations ----------

export function startConversation(cf: CaseFile, pr: CaseProgress, charId: string, context: Conversation["context"]): Conversation | string {
  const c = cf.characters.find((x) => x.id === charId);
  if (!c) return "Unknown character.";
  const conv: Conversation = {
    id: `${charId}:${pr.conversations.length}`,
    characterId: charId,
    context,
    lines: [],
  };
  pr.conversations.push(conv);
  return conv;
}

export function addLine(conv: Conversation, speaker: Line["speaker"], text: string) {
  conv.lines.push({ speaker, text, at: now() });
}

/** Earlier talks with a character off the stand (intake and interviews) that went anywhere, oldest first. */
export function earlierTalks(pr: CaseProgress, charId: string, exceptId?: string): Conversation[] {
  return pr.conversations.filter((c) => c.characterId === charId && c.id !== exceptId
    && (c.context === "intake" || c.context === "interview") && c.lines.some((l) => l.speaker.kind === "player"));
}

/** Lines of a talk not yet written to Documents. Marks them written, so each line is filed once (D32). */
export function takeUnfiled(conv: Conversation): Line[] {
  const lines = conv.lines.slice(conv.filedLines ?? 0);
  conv.filedLines = conv.lines.length;
  return lines;
}

export function priorLines(pr: CaseProgress, charId: string, exceptId?: string): Line[] {
  return pr.conversations.filter((c) => c.characterId === charId && c.id !== exceptId).flatMap((c) => c.lines);
}

// ---------- leads ----------

export interface LeadResult { ok: boolean; message: string; found: Fact[]; dice?: DiceResult; sealed?: boolean; }

export function followLead(cf: CaseFile, pr: CaseProgress, career: Career, leadId: string, rng: Rng = defaultRng): LeadResult {
  const lead = cf.leads.find((l) => l.id === leadId);
  if (!lead) return { ok: false, message: "No such lead.", found: [] };
  if (pr.leadsDone.includes(leadId)) return { ok: false, message: "Already done.", found: [] };
  if (career.money < lead.money) return { ok: false, message: `That costs $${lead.money}. You can't afford it.`, found: [] };
  career.money -= lead.money; // discovery has no time limit (D42): only money is spent
  pr.leadsDone.push(leadId);
  let dice: DiceResult | undefined;
  if (lead.check) {
    dice = check(lead.label, lead.check.dc, [{ label: skillLabel(lead.check.skill), value: career.skills[lead.check.skill] }], rng);
    pr.log.push(dice);
    if (!dice.success) return { ok: true, message: lead.failText ?? "It came to nothing.", found: [], dice };
  }
  if (lead.subpoena) {
    // Subpoenaed records go to the court; the judge decides whether the defense sees them (D43).
    (pr.sealed ??= []).push(lead.id);
    return { ok: true, message: "The records went sealed to the court.", found: [], dice, sealed: true };
  }
  const found = lead.reveals.filter((id) => findFact(cf, pr, id)).map((id) => cf.facts.find((f) => f.id === id)!);
  return { ok: true, message: found.length ? "New finding." : "Nothing new.", found, dice };
}

export const SEALED_TEXT = "The custodian sends the records sealed to the court, not to you (PC 1326). They'll wait there until you ask the judge to release them.";

/** Subpoenaed records waiting at the court for the judge to release them (D43). */
export function sealedLeads(cf: CaseFile, pr: CaseProgress) {
  return (pr.sealed ?? []).map((id) => cf.leads.find((l) => l.id === id)!).filter(Boolean);
}

/**
 * The judge reviews a request to release subpoenaed records in chambers (PC 1326; D45): the
 * People aren't heard. One roll of the player's, at a motion's odds against a low bar, so most
 * fair requests go through and a baseless one can't. One renewed request is allowed if denied.
 */
export function releaseRecords(cf: CaseFile, pr: CaseProgress, career: Career, leadId: string, score: number, rng: Rng = defaultRng): { released: boolean; found: Fact[]; dice?: DiceResult; error?: string } {
  const lead = cf.leads.find((l) => l.id === leadId);
  if (!lead || !(pr.sealed ?? []).includes(leadId)) return { released: false, found: [], error: "Those records aren't waiting at the court." };
  const tries = (pr.releaseTries ??= {});
  if ((tries[leadId] ?? 0) >= RELEASE_TRIES) return { released: false, found: [], error: "The judge has ruled on these records and won't revisit it." };
  tries[leadId] = (tries[leadId] ?? 0) + 1;
  const dice = check(`Release: ${lead.label}`, motionTarget(pr, career, RELEASE_BAR, score), [{ label: "Precedent", value: career.skills.precedent }], rng, score >= MIN_WINNING_SCORE);
  pr.log.push(dice);
  if (!dice.success) return { released: false, found: [], dice };
  pr.sealed = pr.sealed!.filter((id) => id !== leadId);
  const found = lead.reveals.filter((id) => findFact(cf, pr, id)).map((id) => cf.facts.find((f) => f.id === id)!);
  addDoc(pr, "records", releasedTitle(lead), recordsBody(cf, lead));
  return { released: true, found, dice };
}

/** The title of the document a release files (L39). */
export const releasedTitle = (lead: Lead) => `Released records: ${lead.label.replace(/^Subpoena (the )?/i, "").replace(/^./, (c) => c.toUpperCase())}`;

/**
 * What the released records show, kept in Documents for the lawyer to reread (L39): every fact
 * the lead covers, even ones already known some other way, or a plain note that there's nothing.
 */
export function recordsBody(cf: CaseFile, lead: Lead): string {
  const facts = lead.reveals.map((id) => cf.facts.find((f) => f.id === id)!).filter(Boolean);
  if (!facts.length) return "Produced under subpoena (PC 1326) and released by the court. You read them through: nothing in them matters to this case.";
  return `Produced under subpoena (PC 1326) and released by the court. What they show:\n\n${facts.map((f) => `• ${f.text}${f.helpsDefense ? "" : " (This hurts your client.)"}`).join("\n")}\n\nYou can list them as exhibits with your witness list. The People only see what you list.`;
}

/**
 * Saves from before L39: subpoenas released with no records document. File one for each lead
 * whose records came out (some of its facts found, nothing sealed). Idempotent.
 */
export function fileMissingRecords(cf: CaseFile, pr: CaseProgress): number {
  let n = 0;
  for (const lead of cf.leads) {
    if (!lead.subpoena || !pr.leadsDone.includes(lead.id) || (pr.sealed ?? []).includes(lead.id)) continue;
    if (!lead.reveals.some((id) => pr.foundFacts.includes(id))) continue;
    if (pr.docs.some((d) => d.kind === "records" && d.title === releasedTitle(lead))) continue;
    addDoc(pr, "records", releasedTitle(lead), recordsBody(cf, lead)); n++;
  }
  return n;
}

/** Records the judge has released, for the lawyer and the investigator to refer to (L39). */
export function releasedRecords(cf: CaseFile, pr: CaseProgress) {
  return pr.docs.filter((d) => d.kind === "records");
}

/** Can the lawyer still ask for these sealed records? (D45: one renewed request.) */
export const canRequestRelease = (pr: CaseProgress, leadId: string) => (pr.releaseTries?.[leadId] ?? 0) < RELEASE_TRIES;

// ---------- open investigation ----------

/** Characters the player can talk to: everyone in the DA's packet plus anyone they've found. */
export function knownCharacters(cf: CaseFile, pr: CaseProgress) {
  return cf.characters.filter((c) => !c.hidden || c.id === cf.clientId || (pr.contacts ?? []).includes(c.id));
}

export function hiddenCharacters(cf: CaseFile, pr: CaseProgress) {
  return cf.characters.filter((c) => c.hidden && c.id !== cf.clientId && !(pr.contacts ?? []).includes(c.id));
}

export type InvestigationDecision =
  | { kind: "lead"; id: string; narration: string }
  | { kind: "person"; id: string; narration: string }
  | { kind: "none"; plausible: boolean; narration: string; subpoena?: boolean };

/** A subpoena that matched no lead still ends: the return comes back empty, said plainly (L42). */
export const EMPTY_RETURN_TEXT = "The custodian's return comes back a week later. Nothing in it bears on this case.";

/** Apply the investigator's decision. The engine checks costs and decides what is found. */
export function applyInvestigation(cf: CaseFile, pr: CaseProgress, career: Career, ask: string, d: InvestigationDecision, rng: Rng = defaultRng):
  { inv: Investigation; found: Fact[]; dice?: DiceResult; error?: string } {
  const log = (pr.investigations ??= []);
  const base = { ask, narration: d.narration, findings: [] as string[], at: now() };
  if (d.kind === "lead") {
    const lead = cf.leads.find((l) => l.id === d.id);
    if (lead && !pr.leadsDone.includes(lead.id)) {
      const r = followLead(cf, pr, career, lead.id, rng);
      if (!r.ok) return { inv: { ...base, outcome: "refused", blocks: 0, money: 0 }, found: [], error: r.message };
      const inv: Investigation = { ...base, narration: r.dice && !r.dice.success ? `${d.narration} ${lead.failText ?? "It comes to nothing."}`
        : r.sealed ? `${d.narration} ${SEALED_TEXT}` : d.narration, outcome: "lead", findings: r.found.map((f) => f.id), sealed: r.sealed ? lead.id : undefined, blocks: 0, money: lead.money };
      log.push(inv);
      return { inv, found: r.found, dice: r.dice };
    }
  }
  if (d.kind === "person") {
    const ch = cf.characters.find((c) => c.id === d.id);
    if (ch) {
      if (ch.hidden && !(pr.contacts ?? []).includes(ch.id)) (pr.contacts ??= []).push(ch.id);
      const inv: Investigation = { ...base, outcome: "person", contact: ch.id, blocks: 0, money: 0 };
      log.push(inv);
      return { inv, found: [] };
    }
  }
  // A dead end costs nothing: discovery has no time limit (D42).
  const plausible = d.kind === "none" ? d.plausible : true;
  const emptyReturn = d.kind === "none" && plausible && d.subpoena;
  const inv: Investigation = { ...base, ...(emptyReturn ? { narration: `${d.narration} ${EMPTY_RETURN_TEXT}` } : {}), outcome: plausible ? "none" : "refused", blocks: 0, money: 0 };
  log.push(inv);
  return { inv, found: [] };
}

// ---------- motions ----------

export const BAR_WORDS = ["", "Low", "Modest", "Moderate", "High", "Very high"];

/**
 * An open-ended motion the player wrote, as the clerk read it. If it matches one of the case's
 * hidden legal openings (a MotionDef) it carries that motion's effects; otherwise it can win at
 * most a small edge. The engine, not the clerk, owns outcomes.
 */
export interface MotionClass { matchedId: string | null; title: string; rule: string; bar: number; barReason: string; }

export function motionForClass(cf: CaseFile, pr: CaseProgress, mc: MotionClass): MotionDef {
  const m = mc.matchedId ? cf.motions.find((x) => x.id === mc.matchedId) : undefined;
  if (m && !pr.motionsFiled.includes(m.id)) return m;
  return {
    id: `open-${(pr.motionsFiled.length + 1)}-${Date.now().toString(36)}`,
    name: mc.title || "Defense motion",
    summary: "A motion the defense raised on its own theory.",
    rule: mc.rule,
    difficulty: 0,
    supportedBy: [],
    effects: [{ kind: "strength", amount: -4 }, { kind: "jury", amount: 1 }],
  };
}

/**
 * The legal bar (1-5): how demanding the law is for this remedy on these facts, regardless of
 * how well it's argued. The AI's read is anchored to the case file for the case's real openings,
 * and goes up a step when nothing in the case notes supports the motion.
 */
export function legalBar(cf: CaseFile, pr: CaseProgress, m: MotionDef, aiBar: number): number {
  let bar = clamp(Math.round(aiBar) || 3, 1, 5);
  const designed = cf.motions.find((x) => x.id === m.id);
  if (designed) {
    bar = Math.round((bar + 1 + Math.round(designed.difficulty / 2)) / 2);
    if (designed.supportedBy.length && !designed.supportedBy.some((id) => pr.foundFacts.includes(id))) bar += 1;
  }
  return clamp(bar, 1, 5);
}

/** Bonuses the lawyer brings to any motion roll. */
export function motionMods(career: Career, m: MotionDef) {
  const mods = [{ label: "Precedent", value: career.skills.precedent }];
  if (career.backstory === "ex_cop" && ["Miranda", "4th Am / PC 1538.5", "EC 1400"].includes(m.rule)) mods.push({ label: "Ex-cop instincts", value: 2 });
  return mods;
}

/**
 * The number to beat on d20 + bonuses: 11 when the argument exactly meets the bar, 3 easier for
 * every step the argument clears it and 3 harder for every step it falls short.
 */
export function motionTarget(pr: CaseProgress, career: Career, bar: number, score: number): number {
  let dc = 11 + 3 * (bar - score);
  if (career.backstory === "fallen_star") dc += 1;
  return dc + credibilityPenalty(pr);
}

export function fileMotion(cf: CaseFile, pr: CaseProgress, career: Career, motionId: string | MotionDef, score: number, bar: number, rng: Rng = defaultRng): DiceResult {
  const m = typeof motionId === "string" ? cf.motions.find((x) => x.id === motionId)! : motionId;
  const mods = motionMods(career, m);
  const dice = check(m.name, motionTarget(pr, career, bar, score), mods, rng, score >= MIN_WINNING_SCORE);
  pr.log.push(dice);
  pr.motionsFiled.push(m.id);
  if (dice.success) {
    for (const e of m.effects) {
      if (e.kind === "suppress" && !pr.suppressed.includes(e.evidenceId)) pr.suppressed.push(e.evidenceId);
      if (e.kind === "strength") pr.strengthShift += e.amount;
      if (e.kind === "reduce_charge") pr.chargeReduced = true;
      if (e.kind === "jury") pr.juryMood = clamp(pr.juryMood + e.amount, -2, 2);
    }
  }
  return dice;
}

// ---------- bluffing ----------

/** Each bluff the prosecution has caught makes the court 2 harder to persuade. */
export function credibilityPenalty(pr: CaseProgress) { return Math.max(0, -(pr.credibility ?? 0)) * 2; }

export type { ClaimCheck } from "./types";

/**
 * The claims the People object to (L29): a real prosecutor picks their spots, the most damaging
 * first (contradictions), at most MAX_OBJECTIONS. The rest go unchallenged and cost nothing.
 */
export function objectionsTo(claims: OutsideClaim[]): { objected: OutsideClaim[]; unchallenged: OutsideClaim[] } {
  const ranked = [...claims.slice(0, 3)].sort((a, b) => Number(b.contradicts) - Number(a.contradicts));
  return { objected: ranked.slice(0, MAX_OBJECTIONS), unchallenged: ranked.slice(MAX_OBJECTIONS) };
}

/**
 * The People object and the judge rules at once (D25, D34). No back-and-forth:
 * - A claim that contradicts the record is sustained outright.
 * - An unsupported one is ruled on a hidden roll of the player's: d20 + Composure vs 12 + case
 *   difficulty. Win and it's overruled; lose and it's sustained. The player sees only the ruling.
 * A sustained claim costs 1 point of argument score (never below 2 on its own) and 1 credibility,
 * which makes later motions harder and sours the jury.
 */
export function challengeClaims(
  cf: CaseFile, pr: CaseProgress, career: Career,
  claims: OutsideClaim[], score: number, rng: Rng = defaultRng,
): { score: number; results: ClaimCheck[] } {
  const { objected, unchallenged } = objectionsTo(claims);
  let s = score;
  const results: ClaimCheck[] = objected.map((c) => {
    let caught = c.contradicts;
    if (!caught) {
      const dice = check("The judge rules on the objection", 12 + cf.difficulty, [{ label: "Composure", value: career.skills.composure }], rng);
      pr.log.push(dice);
      caught = !dice.success;
    }
    if (caught) { s = Math.max(Math.min(s, 2), s - 1); pr.credibility = (pr.credibility ?? 0) - 1; }
    return { ...c, caught, challenged: true };
  });
  for (const c of unchallenged) results.push({ ...c, caught: false, challenged: false });
  return { score: s, results };
}

/**
 * Openings aren't objected to; instead, promises the defense never backed up come back in the
 * People's rebuttal ("Counsel promised you footage. Where is it?"), which the defense can't
 * answer. The prosecutor presses at most MAX_OBJECTIONS of them; each costs a point of jury mood.
 * No roll: the other side never rolls (D34).
 */
export function brokenPromises(pr: CaseProgress, unkept: OutsideClaim[]): ClaimCheck[] {
  return unkept.slice(0, 3).map((c, i) => {
    const pressed = i < MAX_OBJECTIONS;
    if (pressed) pr.juryMood = clamp(pr.juryMood - 1, -2, 2);
    return { ...c, caught: pressed, challenged: pressed };
  });
}

// ---------- plea ----------

export function pleaTierIndex(cf: CaseFile, pr: CaseProgress): number {
  const s = caseStrength(cf, pr);
  let i = cf.pleaTiers.findIndex((t) => s >= t.minStrength);
  if (i < 0) i = cf.pleaTiers.length - 1;
  if (pr.offerImproved) i = Math.min(i + 1, cf.pleaTiers.length - 1);
  return i;
}

export function counterPlea(cf: CaseFile, pr: CaseProgress, career: Career, score: number, rng: Rng = defaultRng): DiceResult {
  pr.pleaCountered = true;
  const dice = check("Counteroffer", 13, [
    { label: "Rhetoric", value: career.skills.rhetoric },
    { label: `Argument (${score}/5)`, value: argumentRollMod(score) },
    { label: "Reputation", value: clamp(career.reputation, -2, 3) },
  ], rng, score >= MIN_WINNING_SCORE);
  pr.log.push(dice);
  if (dice.success) pr.offerImproved = true;
  return dice;
}

/** Does the client follow the lawyer's advice? */
export function clientFollows(cf: CaseFile, pr: CaseProgress, career: Career, rng: Rng = defaultRng): { follows: boolean; dice?: DiceResult } {
  const att = pr.attitudes[cf.clientId] ?? 0;
  if (att >= 1) return { follows: true };
  const dice = check("Persuade your client", 12, [
    { label: "Rhetoric", value: career.skills.rhetoric },
    { label: "Client's trust", value: att },
  ], rng);
  pr.log.push(dice);
  return { follows: dice.success, dice };
}

export function acceptPlea(cf: CaseFile, pr: CaseProgress): NonNullable<CaseProgress["result"]> {
  const tier = cf.pleaTiers[pleaTierIndex(cf, pr)];
  const fee = cf.fee.appointed ? 0 : tier.rating >= 3 ? cf.fee.bonusFull : tier.rating >= 2 ? cf.fee.bonusPartial : 0;
  const rep = [-1, 0, 1, 1][tier.rating];
  pr.result = { outcome: "plea", text: tier.terms, fee, rep };
  pr.phase = "verdict";
  return pr.result;
}

// ---------- trial ----------

// A good defense argument weakens the People's case: strengthShift goes down (L4).
// Each scorer returns the Effect it applied; the UI displays that and never recomputes it.

/** What an argument score adds to its roll (counteroffer, closing). */
export const argumentRollMod = (score: number) => SCORE_MOD[score] ?? 0;

function applyEffect(pr: CaseProgress, strength: number, jury = 0, roll = 0): Effect {
  const before = pr.juryMood;
  pr.strengthShift += strength;
  pr.juryMood = clamp(pr.juryMood + jury, -2, 2);
  return { strength, jury: pr.juryMood - before, roll };
}

/**
 * How much an argument moves the People's case, per point from 3 (D37). Clearing the bar helps
 * at the full rate; falling short hurts at half that, so a plain effort is never worse than a
 * strong one is good. Positive hurts the defense (L4).
 */
export const swing = (score: number, perPoint: number) =>
  score >= 3 ? (3 - score) * perPoint : Math.ceil((3 - score) * perPoint / 2);

export function scoreOpening(pr: CaseProgress, score: number): Effect {
  return applyEffect(pr, swing(score, 3), score >= 3 ? score - 3 : score === 1 ? -1 : 0);
}

export function scoreCross(pr: CaseProgress, score: number): Effect {
  return applyEffect(pr, swing(score, 3));
}

export function scoreClosing(pr: CaseProgress, score: number): Effect {
  pr.closingMod = argumentRollMod(score);
  return applyEffect(pr, swing(score, 6), 0, pr.closingMod);
}

/** Whether a ruling document granted the motion. Reads the ORDER line only: the judge's words may say either. */
export const rulingGranted = (body: string) => /ORDER:\s*GRANTED/.test(body);

// ---------- the defense case ----------

/** Who the defense may list: the client, and anyone not on the People's side the lawyer has actually interviewed. */
export function eligibleDefenseWitnesses(cf: CaseFile, pr: CaseProgress) {
  const talkedTo = new Set(pr.conversations.filter((c) => c.context !== "cross" && c.lines.some((l) => l.speaker.kind === "player")).map((c) => c.characterId));
  return cf.characters.filter((c) => c.id === cf.clientId
    || (c.side !== "prosecution" && (!c.hidden || (pr.contacts ?? []).includes(c.id)) && talkedTo.has(c.id)));
}

/** A reluctant witness comes only under subpoena, and it shows on the stand. */
export const needsSubpoena = (cf: CaseFile, pr: CaseProgress, id: string) => id !== cf.clientId && (pr.attitudes[id] ?? 0) < 0;

/** File the defense witness list (PC 1054.3: the People get it too). Returns an error or null. */
export function fileWitnessList(cf: CaseFile, pr: CaseProgress, ids: string[], exhibits: string[] = []): string | null {
  const ok = new Set(eligibleDefenseWitnesses(cf, pr).map((c) => c.id));
  const list = [...new Set(ids)];
  if (list.length > MAX_DEFENSE_WITNESSES) return `You can list at most ${MAX_DEFENSE_WITNESSES} witnesses.`;
  if (list.some((id) => !ok.has(id))) return "You can only call people you've interviewed.";
  const okEx = new Set(exhibitCandidates(cf, pr).map((f) => f.id));
  const ex = [...new Set(exhibits)];
  if (ex.length > MAX_EXHIBITS) return `You can list at most ${MAX_EXHIBITS} exhibits.`;
  if (ex.some((id) => !okEx.has(id))) return "You can only list records you've found.";
  pr.defenseWitnesses = list;
  pr.exhibits = ex;
  pr.testimony ??= {};
  admitExhibits(pr, cf);
  return null;
}

const testimonyOf = (pr: CaseProgress, id: string): Testimony => ((pr.testimony ??= {})[id] ??= { shift: 0, harmful: [], done: false });

/** A defense witness testifies to a helpful fact the lawyer already knew: now the jury has heard it. */
export function admitFact(cf: CaseFile, pr: CaseProgress, witnessId: string, factId: string): boolean {
  const f = cf.facts.find((x) => x.id === factId);
  const list = (pr.admitted ??= []);
  if (!f || !f.helpsDefense || list.includes(factId) || !f.knownBy.includes(witnessId)) return false;
  list.push(factId);
  pr.strengthShift -= ADMIT_STRENGTH;
  testimonyOf(pr, witnessId).shift -= ADMIT_STRENGTH;
  return true;
}

/** Note a helpful fact first revealed on the stand by a defense witness (findFact already moved strength). */
export function noteCourtReveal(pr: CaseProgress, witnessId: string, factId: string) {
  const list = (pr.admitted ??= []);
  if (!list.includes(factId)) list.push(factId);
  testimonyOf(pr, witnessId).shift -= COURT_REVEAL_STRENGTH;
}

/** A damaging fact comes out in open court (the jury hears it; the DA can use it). Once per fact. */
export function harmInCourt(cf: CaseFile, pr: CaseProgress, witnessId: string, factId: string): boolean {
  const f = cf.facts.find((x) => x.id === factId);
  const t = testimonyOf(pr, witnessId);
  if (!f || f.helpsDefense || Object.values(pr.testimony ?? {}).some((x) => x.harmful.includes(factId))) return false;
  if (!pr.foundFacts.includes(factId)) pr.foundFacts.push(factId);
  t.harmful.push(factId);
  pr.strengthShift += HARM_IN_COURT;
  t.shift += HARM_IN_COURT;
  return true;
}

export function scoreDirect(pr: CaseProgress, witnessId: string, score: number): Effect {
  const e = applyEffect(pr, swing(score, 3));
  const t = testimonyOf(pr, witnessId);
  t.directScore = score;
  t.shift += e.strength;
  return e;
}

export interface CrossPlan { harmful: Fact[]; weakness?: string; dice?: DiceResult; impeached: boolean; }

/**
 * The People cross-examine a defense witness. The engine decides what comes out: damaging facts the
 * witness knows (the jury hears them) and whether the attack on their credibility lands.
 */
export function prosecutionCross(cf: CaseFile, pr: CaseProgress, witnessId: string, rng: Rng = defaultRng): CrossPlan {
  const w = cf.characters.find((c) => c.id === witnessId);
  const t = testimonyOf(pr, witnessId);
  if (!w || t.done) return { harmful: [], impeached: false };
  const harmful = cf.facts.filter((f) => !f.helpsDefense && f.knownBy.includes(witnessId));
  for (const f of harmful) harmInCourt(cf, pr, witnessId, f.id);
  let dice: DiceResult | undefined;
  let impeached = false;
  if (w.weakness) {
    const prepared = Math.min(2, (pr.statements ?? []).filter((s) => s.by === witnessId).length);
    const mods = [
      { label: "Trusts you", value: clamp(pr.attitudes[witnessId] ?? 0, -3, 3) },
      { label: "Your preparation", value: prepared },
    ];
    if (needsSubpoena(cf, pr, witnessId)) mods.push({ label: "Here under subpoena", value: -2 });
    dice = check(`${w.name} holds up under cross`, IMPEACH_DC + cf.difficulty, mods, rng);
    pr.log.push(dice);
    impeached = !dice.success;
    if (impeached) {
      // A discredited witness: the jury discounts half of what they gave the defense, and it sours the room.
      const back = Math.max(3, Math.round(Math.max(0, -t.shift) / 2));
      pr.strengthShift += back;
      t.shift += back;
      pr.juryMood = clamp(pr.juryMood - 1, -2, 2);
    }
  }
  t.impeached = impeached;
  t.dice = dice;
  t.done = true;
  return { harmful, weakness: w.weakness, dice, impeached };
}

/**
 * The People's case runs in their order (D36): the next prosecution witness to take the stand,
 * or undefined once all have testified and the People rest.
 */
export function nextPeoplesWitness(cf: CaseFile, pr: CaseProgress) {
  return cf.characters.find((c) => c.testifies && !pr.crossDone.includes(c.id));
}

/** "No questions, Your Honor": the witness steps down without a cross. */
export function waiveCross(pr: CaseProgress, witnessId: string) {
  if (!pr.crossDone.includes(witnessId)) pr.crossDone.push(witnessId);
}

export function verdictDC(cf: CaseFile, pr: CaseProgress) {
  return 4 + Math.round(caseStrength(cf, pr) / 5);
}

/**
 * The jury's one roll. Once a case has a result, later calls return it with no dice and roll
 * nothing: the verdict is committed once, however many times deliberation is started (L37, #8).
 */
export function rollVerdict(cf: CaseFile, pr: CaseProgress, career: Career, rng: Rng = defaultRng): { dice: DiceResult | null; result: NonNullable<CaseProgress["result"]> } {
  if (pr.result) return { dice: null, result: pr.result };
  const dc = verdictDC(cf, pr);
  const dice = check("The jury", dc, [
    { label: "Closing argument", value: pr.closingMod },
    { label: "Jury mood", value: pr.juryMood },
    { label: "Composure", value: Math.floor(career.skills.composure / 2) },
    { label: "Credibility with the court", value: -Math.min(3, credibilityPenalty(pr) / 2) },
  ], rng);
  pr.log.push(dice);
  const margin = dice.total - dc;
  const hasLesser = !!cf.lesserCharge && !pr.chargeReduced;
  let outcome: "acquittal" | "lesser" | "hung" | "guilty";
  if (dice.roll === 20 || margin >= 5) outcome = "acquittal";
  else if (dice.success) outcome = hasLesser ? "lesser" : "acquittal";
  else if (margin >= -2) outcome = "hung";
  else outcome = "guilty";
  // A reduced charge that ends in "guilty" is a conviction on the lesser count.
  const text = outcome === "guilty" && pr.chargeReduced ? cf.outcomes.lesser : cf.outcomes[outcome];
  const fee = cf.fee.appointed ? 0
    : outcome === "acquittal" ? cf.fee.bonusFull
    : outcome === "lesser" ? cf.fee.bonusPartial
    : outcome === "hung" ? Math.round(cf.fee.bonusPartial / 2) : 0;
  const rep = { acquittal: 2, lesser: 1, hung: 0, guilty: pr.chargeReduced ? 0 : -1 }[outcome];
  pr.result = { outcome, text, fee, rep };
  pr.phase = "verdict";
  return { dice, result: pr.result };
}

// ---------- closing a case ----------

export function takeCase(cf: CaseFile, career: Career) {
  career.activeCaseId = cf.id;
  career.board = career.board.filter((id) => id !== cf.id);
  career.money += cf.fee.retainer;
}

export function closeCase(cf: CaseFile, pr: CaseProgress, career: Career) {
  const r = pr.result!;
  career.money += r.fee;
  career.reputation = clamp(career.reputation + r.rep, -5, 10);
  career.closed.push({ caseId: cf.id, title: cf.title, outcome: r.outcome, fee: r.fee + cf.fee.retainer });
  career.activeCaseId = undefined;
  pr.phase = "closed";
}

export function skillLabel(s: Skill) { return s[0].toUpperCase() + s.slice(1); }
