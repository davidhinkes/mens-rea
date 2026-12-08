import { attitudeWord as attitudeOf } from "../engine/rules";
import { type Career, type CaseFile, type CaseProgress } from "../engine/types";
import { AgentError, type Agent } from "../harness/agent";
import { type Store } from "../store/store";
import { GAME_KEY, gameSave } from "../store/snapshot";
import { type Health } from "../harness/api";
import { toast } from "./kit";
import vanceJson from "../../content/cases/vance.json";

// Shared UI state. Importers read these live; only the setters below change them.
export const vance = vanceJson as unknown as CaseFile;
export const app = document.getElementById("app")!;
export let agent: Agent;
export let store: Store;
export let career: Career | null = null;
export const cases: Record<string, CaseFile> = { [vance.id]: vance };
export let pr: CaseProgress | null = null;
export let screen: "title" | "create" | "office" | "case" = "title";
export let genStatus = "";
export let health: Health | null = null;

/**
 * Save the career and the open case's progress in one write, so a failed save can never leave a
 * career pointing at a case whose progress is missing (L38, #7).
 */
export const saveGame = () => career && store.set(GAME_KEY, gameSave(career, pr)).catch(() => toast("Couldn't save the game."));

export const cf = () => cases[pr!.caseId];

export const client = (c: CaseFile) => c.characters.find((x) => x.id === c.clientId)!;

export const attitudeWord = (a: number) => { const w = attitudeOf(a); return w[0].toUpperCase() + w.slice(1); };

export const dollars = (n: number) => `$${n.toLocaleString()}`;

export function show(el: HTMLElement) { app.replaceChildren(el); }

export function agentErrorText(e: unknown) {
  const code = e instanceof AgentError ? e.code : "upstream_error";
  if (code === "not_granted") return "Claude isn't allowed for this page. Allow it when asked, then try again.";
  if (code === "rate_limited") return "Claude is busy or you've hit a usage limit. Wait a moment and try again.";
  if (code === "refused") return "Claude declined to answer that. Try saying it differently.";
  if (code === "cancelled") return "Stopped.";
  return "Claude couldn't answer just now. Try again.";
}

let renderer: () => void = () => {};
/** main.ts registers the screen dispatcher; everything else just asks for a redraw. */
export const setRenderer = (f: () => void) => { renderer = f; };
export function rerender() { renderer(); }
export function go(s: typeof screen) { screen = s; rerender(); }
export const setCareer = (c: Career | null) => { career = c; };
export const setPr = (p: CaseProgress | null) => { pr = p; };
export const setGenStatus = (t: string) => { genStatus = t; };
export const setHealth = (x: Health | null) => { health = x; };
export const setAgent = (a: Agent) => { agent = a; };
export const setStore = (s: Store) => { store = s; };
