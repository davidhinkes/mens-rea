// Saving, loading, and follow-ups: model calls a phase still needs, started after state changes
// and never while a screen is drawing (L25).
import { addDoc, caseStrength, pleaTierIndex, prosecutionFileText } from "../engine/game";
import { restoreGame } from "../store/snapshot";
import { castText, rulingsText, speak } from "../harness/director";
import { rerender, setCareer, setPr, agent, store, cases, pr, career, screen, saveGame, cf } from "./state";

export const save = () => { saveGame(); followUp(); };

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
  const c = cf(), p = pr!, k = career;
  const idx = pleaTierIndex(c, p);
  if (p.offerTier === idx || !k) return;
  const tier = c.pleaTiers[idx];
  const line = await speak(agent, `${c.prosecutor.name} (${c.prosecutor.style}) makes a plea offer to the defense lawyer in ${c.title}: "${tier.terms}". ${castText(c, k)} The prosecution's case strength is ${caseStrength(c, p)}/100 (higher = more confident).
THE PEOPLE'S FILE (the only facts of this case):
${prosecutionFileText(c, p)}
${rulingsText(p)}
Write what the prosecutor says, 2-3 sentences, in character. Do not change the terms. Mention only facts from the file above, by the names it uses: no other evidence, witnesses, places or items (L43).`, "");
  if (pr !== p || p.phase !== "plea" || pleaTierIndex(c, p) !== idx) return;
  p.offerTier = idx;
  addDoc(p, "offer", "Plea offer", line ? `${tier.terms}\n\n${c.prosecutor.name}: "${line.replace(/^"|"$/g, "")}"` : tier.terms);
  saveGame();
  if (screen === "case") rerender();
}

export async function writeEpilogue() {
  const c = cf(), p = pr!, r = p.result!;
  const t = await speak(agent, `Write a 2-3 sentence epilogue for ${c.title}, in second person to the defense lawyer, grounded and a little grim. What happened: ${r.text}. Hidden truth (you may hint, not spell out): ${c.truth.slice(0, 600)}`, "The file goes in the drawer with the others.");
  if (pr !== p || p.docs.some((d) => d.title === "Epilogue")) return;
  addDoc(p, "note", "Epilogue", t);
  saveGame();
  if (screen === "case") rerender();
}

export async function loadSave() {
  setCareer(null); setPr(null);
  try {
    const g = await restoreGame(store, cases);
    setCareer(g.career); setPr(g.pr);
  } catch { setCareer(null); setPr(null); }
}
