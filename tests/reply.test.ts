import { describe, expect, it } from "vitest";
import { cleanReply } from "../src/harness/director";

describe("L2: cleanReply", () => {
  it("keeps every paragraph, so streamed text never disappears", () => {
    const t = "*Ruth looks up.* Fine.\n\nI walked out past the register.\n\nThen he grabbed me.";
    expect(cleanReply(t)).toBe(t);
  });
  it("shows a paragraph repeated across tool rounds once", () => {
    expect(cleanReply("No, she didn't.\n\nNo, she didn't!\n\nNot at first.")).toBe("No, she didn't.\n\nNot at first.");
  });
  it("is a prefix-stable function of a growing stream", () => {
    const full = "One.\n\nTwo.\n\nThree.";
    let prev = "";
    for (let i = 1; i <= full.length; i++) {
      const now = cleanReply(full.slice(0, i));
      const stable = prev.split("\n\n").slice(0, -1).join("\n\n");
      expect(now.startsWith(stable)).toBe(true);
      prev = now;
    }
  });
});
