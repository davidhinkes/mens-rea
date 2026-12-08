// One save for the whole game (L38, #7): the career, its client board and the active case's
// progress go in a single "game" document, so they always move together. Older saves kept the
// career and each case's progress in separate documents; `restoreGame` still reads those.
import { admitExhibits, fileMissingRecords, newProgress } from "../engine/game";
import { type Career, type CaseFile, type CaseProgress } from "../engine/types";
import { validateCase } from "../engine/validate";
import { type Store } from "./store";

export const GAME_KEY = "game";

export interface GameSave {
  version: 2;
  career: Career;
  progress: CaseProgress | null;   // the active case's progress; null when no case is open
}

/** What to write: the career, and the progress only if it belongs to the career's open case. */
export function gameSave(career: Career, pr: CaseProgress | null): GameSave {
  return { version: 2, career, progress: pr && pr.caseId === career.activeCaseId ? pr : null };
}

/**
 * Load the career, its case files and the open case's progress. Prefers the one-document save;
 * falls back to the older separate documents. Case files that are missing or fail validation are
 * dropped from the board. An open case whose progress never got saved (only possible in the older
 * format) reopens as it was when it was taken, instead of disappearing (L38).
 */
export async function restoreGame(store: Store, cases: Record<string, CaseFile>): Promise<{ career: Career | null; pr: CaseProgress | null }> {
  const snap = await store.get<GameSave>(GAME_KEY);
  let career: Career | null, pr: CaseProgress | null;
  if (snap && snap.version === 2 && snap.career) {
    career = snap.career;
    pr = snap.progress ?? null;
  } else {
    career = await store.get<Career>("career");
    pr = career?.activeCaseId ? await store.get<CaseProgress>(`progress-${career.activeCaseId}`) : null;
  }
  if (!career) return { career: null, pr: null };
  for (const id of [...career.board, ...(career.activeCaseId ? [career.activeCaseId] : [])]) {
    if (cases[id]) continue;
    const c = await store.get<CaseFile>(`case-${id}`);
    if (c && !validateCase(c).length) cases[id] = c;
  }
  career.board = career.board.filter((id) => cases[id]);
  const active = career.activeCaseId && cases[career.activeCaseId];
  if (!active) { career.activeCaseId = undefined; pr = null; }
  else if (!pr || pr.caseId !== active.id) pr = newProgress(active, career);
  else { admitExhibits(pr, active); fileMissingRecords(active, pr); } // older saves (D44, L39)
  return { career, pr };
}
