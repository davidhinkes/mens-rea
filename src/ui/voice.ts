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

export const voiceSupported = () => !!Ctor();

let active: { stop: () => void } | null = null; // one microphone at a time

/** Join what was already typed with what was heard: one space between, nothing doubled. */
export function joinSpoken(before: string, heard: string): string {
  const b = before.replace(/\s+$/, ""), t = heard.trim();
  if (!t) return before;
  return b ? `${b} ${t}` : t.charAt(0).toUpperCase() + t.slice(1);
}

/** A "Speak" button for `ta`, or null where the browser can't recognize speech. */
export function micButton(ta: HTMLTextAreaElement): HTMLButtonElement | null {
  const R = Ctor();
  if (!R) return null;
  const btn = h("button", { class: "ghost small mic", type: "button", "aria-pressed": "false", title: "Speak instead of typing" }, "Speak") as HTMLButtonElement;
  let rec: Recognition | null = null;
  let base = "";

  const stop = () => {
    rec?.stop();
  };
  const reset = () => {
    rec = null;
    if (active?.stop === stop) active = null;
    btn.textContent = "Speak";
    btn.classList.remove("listening");
    btn.setAttribute("aria-pressed", "false");
  };

  btn.onclick = () => {
    if (rec) { stop(); return; }
    active?.stop();
    const r = new R();
    r.continuous = true;      // keep listening through pauses until the player taps Stop
    r.interimResults = true;  // words appear while you talk, and can be fixed before sending
    r.lang = navigator.language || "en-US";
    base = ta.value;
    r.onresult = (e) => {
      if (!ta.isConnected) { r.stop(); return; }
      let heard = "";
      for (let i = 0; i < e.results.length; i++) heard += e.results[i][0].transcript;
      ta.value = joinSpoken(base, heard);
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("The microphone is blocked. Allow it for this site in your browser settings.", 5000);
      else if (e.error !== "no-speech" && e.error !== "aborted") toast("Couldn't hear that. Try again, or use your keyboard's mic.");
    };
    r.onend = reset;
    try { r.start(); } catch { toast("The microphone didn't start. Try again."); return; }
    rec = r;
    active = { stop };
    btn.textContent = "Stop";
    btn.classList.add("listening");
    btn.setAttribute("aria-pressed", "true");
  };
  return btn;
}

/** Stop listening, e.g. when the player sends. */
export const stopListening = () => active?.stop();
