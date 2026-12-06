import "./ui/style.css";
import { getAgent } from "./harness/agent";
import { openStore } from "./store/store";
import { accessCode, serverHealth } from "./harness/api";
import { startRain } from "./ui/kit";
import { setRenderer, setHealth, setAgent, setStore, screen, health, show, rerender } from "./ui/state";
import { followUp, loadSave } from "./ui/flow";
import { titleScreen, accessScreen, accessOk, createScreen } from "./ui/screens/title";
import { officeScreen } from "./ui/screens/office";
import { caseScreen } from "./ui/screens/case";

// Boot and screen dispatch. Screens live in src/ui/screens; shared state in src/ui/state.ts.
setRenderer(() => {
  if (screen === "title") show(titleScreen());
  else if (screen === "create") show(createScreen());
  else if (screen === "office") show(officeScreen());
  else show(caseScreen());
});

async function boot() {
  startRain(document.getElementById("rain") as HTMLCanvasElement);
  setHealth(await serverHealth());
  if (health?.auth && !(accessCode() && (await accessOk()))) {
    show(accessScreen(() => boot()));
    return;
  }
  const [a, st] = await Promise.all([getAgent(health), openStore(health)]);
  setAgent(a); setStore(st);
  await loadSave();
  rerender();
  followUp();
}

boot();
