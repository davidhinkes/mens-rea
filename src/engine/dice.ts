import type { DiceResult } from "./types";

export type Rng = () => number; // returns [0,1)

export const defaultRng: Rng = () => {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
};

export const d20 = (rng: Rng = defaultRng) => 1 + Math.floor(rng() * 20);

export function check(
  label: string,
  dc: number,
  mods: { label: string; value: number }[],
  rng: Rng = defaultRng,
  canWin = true,
): DiceResult {
  const roll = d20(rng);
  const kept = mods.filter((m) => m.value !== 0);
  const total = roll + kept.reduce((s, m) => s + m.value, 0);
  // A natural 20 always succeeds and a natural 1 always fails.
  const success = !canWin ? false : roll === 20 ? true : roll === 1 ? false : total >= dc;
  // A roll that can't succeed says why on screen (L21).
  return { label, roll, mods: kept, total, dc, success, ...(canWin ? {} : { note: "Argument too weak to win, whatever the die says" }) };
}
