import type { Tier } from "./agent";

/**
 * Which model tier each role uses (D9, R9). In the Claude artifact the platform maps tiers to
 * models; on the self-hosted server (server/main.go) quick = claude-haiku-5-5 with thinking
 * off, default = claude-sonnet-5-5 with adaptive thinking. See docs/lessons.md L7.
 */
export const TIER: Record<"character" | "voice" | "narration" | "evaluator" | "generator", Tier> = {
  character: "quick",
  voice: "quick",
  narration: "quick",
  evaluator: "default",
  generator: "complex", // a whole case file: the 16,000-token budget (L28)
};

export const API_MODEL: Record<Tier, string> = {
  quick: "claude-haiku-5-5",
  default: "claude-sonnet-5-5",
  complex: "claude-sonnet-5-5",
};
