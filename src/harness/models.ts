import type { Tier } from "./agent";

/**
 * Which model tier each role uses (D9, R9). In-app tiers map to models by the platform;
 * on the Claude API path (later) quick = claude-haiku-5-5, default = claude-sonnet-5-5.
 */
export const TIER: Record<"character" | "voice" | "narration" | "evaluator" | "generator", Tier> = {
  character: "quick",
  voice: "quick",
  narration: "quick",
  evaluator: "default",
  generator: "default",
};

export const API_MODEL: Record<Tier, string> = {
  quick: "claude-haiku-5-5",
  default: "claude-sonnet-5-5",
  complex: "claude-sonnet-5-5",
};
