// Saving, loading, and follow-ups: model calls a phase still needs, started after state changes
// and never while a screen is drawing (L25).
import { addDoc, caseStrength, pleaTierIndex } from "../engine/game";
import { type Career, type CaseFile, type CaseProgress } from "../engine/types";
import { validateCase } from "../engine/validate";
import { speak } from "../harness/director";
import { rerender, setCareer, setPr, agent, store, career, cases, pr, screen, saveCareer, saveProgress, cf } from "./state";

export const save = () => { saveCareer(); saveProgress(); followUp(); };

const inFlight = new Set<string>();

/** Start whatever the current phase is still missing. Safe to call often: each job runs once. */
export function followUp() {
  if (!pr) return;
  if (pr.phase === "plea") void once(`offer:${pr.caseId}:${pleaTierIndex(cf(), pr)}`, makeOffer);
  if (pr.phase === "verdict" && !pr.docs.some((d) => d.title === "Epilogue")) void once(`epilogue:${pr.caseId}`, writeEpilogue);
}

async function once(key: string, job: () => Promise<void>) {
  if (inFlight.has(key)) return;
  inFlight.add(key);
  try { await job(); } finally { inFlight.delete(key); }
}

/** The People's offer for the current tier, written once, complete (documents are append-only). */
export async function makeOffer() {
  const c = cf(), p = pr!;
  const idx = pleaTierIndex(c, p);
  if (p.offerTier === idx) return;
  const tier = c.pleaTiers[idx];
  const line = await speak(agent, `${c.prosecutor.name} (${c.prosecutor.style}) makes a plea offer to the defense lawyer in ${c.title}: "${tier.terms}". The prosecution's case strength is ${caseStrength(c, p)}/100 (higher = more confident). Write what the prosecutor says, 2-3 sentences, in character. Do not change the terms.`, "");
  if (pr !== p || p.phase !== "plea" || pleaTierIndex(c, p) !== idx) return;
  p.offerTier = idx;
  addDoc(p, "offer", "Plea offer", line ? `${tier.terms}\n\n${c.prosecutor.name}: "${line.replace(/^"|"$/g, "")}"` : tier.terms);
  saveProgress();
  if (screen === "case") rerender();
}

export async function writeEpilogue() {
  const c = cf(), p = pr!, r = p.result!;
  const t = await speak(agent, `Write a 2-3 sentence epilogue for ${c.title}, in second person to the defense lawyer, grounded and a little grim. What happened: ${r.text}. Hidden truth (you may hint, not spell out): ${c.truth.slice(0, 600)}`, "The file goes in the drawer with the others.");
  if (pr !== p || p.docs.some((d) => d.title === "Epilogue")) return;
  addDoc(p, "note", "Epilogue", t);
  saveProgress();
  if (screen === "case") rerender();
}

export async function loadSave() {
  setCareer(null); setPr(null);
  try {
    setCareer(await store.get<Career>("career"));
    if (career) {
      for (const id of [...career.board, ...(career.activeCaseId ? [career.activeCaseId] : [])]) {
        if (cases[id]) continue;
        const c = await store.get<CaseFile>(`case-${id}`);
        if (c && !validateCase(c).length) cases[id] = c;
      }
      career.board = career.board.filter((id) => cases[id]);
      if (career.activeCaseId && cases[career.activeCaseId]) setPr(await store.get<CaseProgress>(`progress-${career.activeCaseId}`));
      if (career.activeCaseId && !pr) career.activeCaseId = undefined;
    }
  } catch { setCareer(null); }
}
