// Voice input (D33): a mic button that types into a text box as you speak, using the browser's
// own speech recognition (Safari: Apple's engine; Chrome: Google's servers). No server, no key.
// Where the browser has none (Firefox), the button doesn't appear and the keyboard's mic still works.
import { h, toast } from "./kit";

interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

const Ctor = (): RecognitionCtor | undefined =>
  (globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition
  ?? (globalThis as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;

/**
 * iPhone browsers other than Safari (Chrome, Firefox, Edge, the Google app) expose the API but
 * Apple doesn't let them use its recognizer, so every attempt fails (L30). Don't offer it there.
 */
const blockedIOSBrowser = () => /iP(hone|ad|od)/.test(navigator.userAgent) && /CriOS|FxiOS|EdgiOS|GSA\//.test(navigator.userAgent);

export const voiceSupported = () => !!Ctor() && !blockedIOSBrowser();

let active: { stop: () => void } | null = null; // one microphone at a time

/** Join what was already typed with what was heard: one space between, nothing doubled. */
export function joinSpoken(before: string, heard: string): string {
  const b = before.replace(/\s+$/, ""), t = heard.trim();
  if (!t) return before;
  return b ? `${b} ${t}` : t.charAt(0).toUpperCase() + t.slice(1);
}

/** iPhone and iPad Safari end recognition at the first pause; there we restart it ourselves. */
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const ERRORS: Record<string, string> = {
  "not-allowed": "The microphone is blocked for this site. Allow it in your browser settings, then try again.",
  "service-not-allowed": "Speech recognition isn't available here. On iPhone, open the game in Safari itself (not inside another app) and turn on Siri in Settings.",
  "audio-capture": "No microphone was found.",
  "network": "Speech recognition needs a connection to your browser's speech service, and it couldn't reach it.",
  "language-not-supported": "Speech recognition doesn't support your language setting here.",
};

/** A "Speak" button for `ta`, or null where the browser can't recognize speech. */
export function micButton(ta: HTMLTextAreaElement): HTMLButtonElement | null {
  const R = Ctor();
  if (!R || blockedIOSBrowser()) return null;
  const btn = h("button", { class: "ghost small mic", type: "button", "aria-pressed": "false", title: "Speak instead of typing" }, "Speak") as HTMLButtonElement;
  let rec: Recognition | null = null;
  let wanted = false;        // the player wants to keep talking until they tap Stop
  let heardAny = false;      // anything at all came back this session
  let restarts = 0;
  let userStopped = false;
  let base = "";
  let hint = 0;

  const setIdle = () => {
    rec = null;
    wanted = false;
    if (active?.stop === stop) active = null;
    clearTimeout(hint);
    btn.textContent = "Speak";
    btn.classList.remove("listening");
    btn.setAttribute("aria-pressed", "false");
    ta.placeholder = ta.dataset.placeholder ?? ta.placeholder;
  };
  const stop = () => { wanted = false; userStopped = true; rec?.stop(); if (!rec) setIdle(); };

  const begin = () => {
    const r = new R();
    // Elsewhere one session runs through pauses; on iOS each session ends at a pause and we start
    // another, keeping what was heard so far (L30).
    r.continuous = !isIOS();
    r.interimResults = true;
    r.lang = navigator.language || "en-US";
    base = ta.value;
    r.onresult = (e) => {
      if (!ta.isConnected) { stop(); return; }
      heardAny = true;
      restarts = 0;
      let heard = "";
      for (let i = 0; i < e.results.length; i++) heard += e.results[i][0].transcript;
      ta.value = joinSpoken(base, heard);
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return; // a pause, or our own stop
      wanted = false;
      userStopped = true; // the error message says what happened; no second hint
      toast(ERRORS[e.error] ?? `Speech recognition failed (${e.error}). Your keyboard's mic button still works.`, 6000);
    };
    r.onend = () => {
      if (wanted && ta.isConnected && restarts < 20) {
        restarts++;
        try { begin(); return; } catch { /* fall through to idle */ }
      }
      if (!heardAny && !userStopped) toast("Didn't catch anything. If you opened the game from a link inside another app, open it in Safari or Chrome itself.", 6000);
      setIdle();
    };
    r.start();
    rec = r;
  };

  btn.onclick = () => {
    if (rec || wanted) { stop(); return; }
    active?.stop();
    wanted = true; heardAny = false; restarts = 0; userStopped = false;
    try { begin(); } catch (e) { setIdle(); toast(`The microphone didn't start (${(e as Error).message || "unknown error"}).`, 6000); return; }
    active = { stop };
    btn.textContent = "Stop";
    btn.classList.add("listening");
    btn.setAttribute("aria-pressed", "true");
    ta.dataset.placeholder = ta.placeholder;
    ta.placeholder = "Listening... talk now";
    // Nothing after a few seconds usually means the mic isn't reaching the recognizer.
    hint = window.setTimeout(() => { if (wanted && !heardAny) toast("Still listening, but nothing's coming through yet.", 3000); }, 5000);
  };
  return btn;
}

/** Stop listening, e.g. when the player sends. */
export const stopListening = () => active?.stop();
