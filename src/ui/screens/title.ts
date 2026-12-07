// Title screen, access code, sync code and character creation.
import { newCareer } from "../../engine/game";
import { BACKSTORIES, SKILL_INFO } from "../../engine/rules";
import { SKILLS, type BackstoryId } from "../../engine/types";
import { ServerStore, setPlayerId, validPlayerId } from "../../store/store";
import { ApiAgent, apiHeaders, setAccessCode } from "../../harness/api";
import { h, toast } from "../kit";
import { rerender, go, setCareer, setPr, vance, agent, store, career, pr, saveCareer, setStore } from "../state";
import { loadSave } from "../flow";

export function titleScreen() {
  const where = agent instanceof ApiAgent ? "this server's Claude API key" : "your Claude account";
  const saves = store.kind === "db" ? "synced to your Claude account" : store.kind === "server" ? "kept on this server" : "this browser only";
  const status = agent.mode === "claude"
    ? h("div", { class: "status" }, "Characters are played by ", h("b", null, "Claude"), ` using ${where}. Saves: `, h("b", null, saves), ".")
    : h("div", { class: "status" }, "Claude isn't available here, so characters are placeholders. Open this page in Claude, or run the server with an API key, to play for real.");
  return h("div", { class: "title-screen" },
    h("div", { class: "logo" }, "Mens Rea", h("small", null, "A Los Angeles legal drama")),
    h("p", { class: "intro" }, "Fog off the harbor, a stack of files on the desk, and a county that has already decided your clients are guilty. Find out what they meant to do."),
    h("div", { class: "stack", style: { maxWidth: "320px", margin: "0 auto", width: "100%" } },
      career ? h("button", { onclick: () => { go(career!.activeCaseId && pr ? "case" : "office"); } }, `Continue as ${career.name}`) : null,
      newCareerButton()),
    status,
    store instanceof ServerStore ? syncPanel(store) : null);
}

/** Starting over replaces the saved career, so with one on file it takes a second tap (L26). */
export function newCareerButton() {
  if (!career) return h("button", { onclick: () => { go("create"); } }, "Begin");
  const b = h("button", { class: "ghost" }, "Start a new career") as HTMLButtonElement;
  let armed = false;
  b.onclick = () => {
    if (armed) { go("create"); return; }
    armed = true;
    b.textContent = `Tap again to replace ${career!.name}'s career`;
    b.classList.add("blood");
    setTimeout(() => { armed = false; b.textContent = "Start a new career"; b.classList.remove("blood"); }, 4000);
  };
  return b;
}

/** Self-hosted saves are keyed by a player id; showing it lets you continue on another device. */
export function syncPanel(st: ServerStore) {
  const input = h("input", { type: "text", placeholder: "Paste a sync code", autocomplete: "off", "aria-label": "Sync code" }) as HTMLInputElement;
  return h("details", { class: "frame small", style: { maxWidth: "420px", margin: "0 auto", textAlign: "left" } },
    h("summary", { class: "sc", style: { cursor: "pointer", color: "var(--brass)" } }, "Play on another device"),
    h("p", { class: "muted", style: { marginTop: "10px" } }, "Your sync code. Enter it on another device to pick up the same career. Keep it private: anyone with it can play your save."),
    h("div", { class: "row" }, h("code", { style: { wordBreak: "break-all", flex: "1" } }, st.player),
      h("button", { class: "ghost small", onclick: async () => { try { await navigator.clipboard.writeText(st.player); toast("Copied."); } catch { toast("Couldn't copy; select it instead."); } } }, "Copy")),
    h("div", { class: "row", style: { marginTop: "10px" } }, input,
      h("button", { class: "small", onclick: async () => {
        if (!validPlayerId(input.value)) { toast("That isn't a sync code."); return; }
        setPlayerId(input.value); setStore(new ServerStore(input.value.trim())); // a new store per code (L33)
        await loadSave(); rerender(); toast(career ? `Welcome back, ${career.name}.` : "No career on that code yet.");
      } }, "Use it")));
}

export function accessScreen(retry: () => void) {
  const input = h("input", { type: "password", placeholder: "Access code", autocomplete: "current-password", "aria-label": "Access code" }) as HTMLInputElement;
  const go = async () => {
    setAccessCode(input.value);
    if (await accessOk()) retry(); else { toast("That code didn't work."); input.select(); }
  };
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") go(); });
  return h("div", { class: "title-screen" },
    h("div", { class: "logo" }, "Mens Rea", h("small", null, "A Los Angeles legal drama")),
    h("p", { class: "intro" }, "This server is private. Enter the access code to play."),
    h("div", { class: "stack", style: { maxWidth: "320px", margin: "0 auto", width: "100%" } }, input, h("button", { onclick: go }, "Enter")));
}

export async function accessOk() {
  try { const r = await fetch("api/store/access-check-0000/probe", { headers: apiHeaders() }); return r.status !== 401; } catch { return false; }
}

export function createScreen() {
  let pick: BackstoryId = "fallen_star";
  const name = h("input", { type: "text", placeholder: "Your name", maxlength: "40", autocomplete: "off", "aria-label": "Your name" }) as HTMLInputElement;
  const cards = (Object.keys(BACKSTORIES) as BackstoryId[]).map((id) => {
    const b = BACKSTORIES[id];
    const card = h("div", { class: "frame choice", role: "button", tabindex: "0", "aria-pressed": String(id === pick) },
      h("h3", null, b.name), h("div", { class: "tag" }, b.tagline), h("p", { class: "small" }, b.description),
      h("ul", { class: "perks" }, b.perks.map((p) => h("li", null, p))),
      h("div", { class: "skillbars" }, SKILLS.map((s) => h("div", null, SKILL_INFO[s].name, h("div", { class: "pips" }, "●".repeat(b.skills[s]) + "○".repeat(Math.max(0, 3 - b.skills[s])))))));
    const choose = () => { pick = id; cards.forEach((c) => c.setAttribute("aria-pressed", String(c === card))); };
    card.addEventListener("click", choose);
    card.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") { e.preventDefault(); choose(); } });
    return card;
  });
  const begin = async () => {
    if (!name.value.trim()) { name.focus(); toast("Give yourself a name."); return; }
    const fresh = newCareer(name.value, pick);
    fresh.board = [vance.id];
    setCareer(fresh);
    setPr(null);
    await store.set(`case-${vance.id}`, vance);
    saveCareer();
    go("office");
  };
  return h("div", { class: "stack" },
    h("h2", null, "Who hung the shingle?"),
    h("p", { class: "muted" }, "Your name goes on the office door. Your past decides how this city treats you."),
    name, ...cards,
    h("button", { onclick: begin }, "Open the office"),
    h("button", { class: "ghost", onclick: () => { go("title"); } }, "Back"));
}
