import { describe, expect, it } from "vitest";
import { isGoDuration, remainingAsGoDuration } from "./duration";

describe("isGoDuration", () => {
  it("accepts what Go's time.ParseDuration accepts for a positive span", () => {
    for (const ok of [
      "30s",
      "5m",
      "2h",
      "2h30m",
      "1h30m15s",
      "1.5h",
      "250ms",
      "10us",
      "10µs",
      "100ns",
    ]) {
      expect(isGoDuration(ok), ok).toBe(true);
    }
  });

  it("rejects anything else", () => {
    for (const bad of [
      "",
      "30",
      "s",
      "5 m",
      "2d",
      "1h 30m",
      "-5m",
      "five minutes",
      "30s!",
    ]) {
      expect(isGoDuration(bad), bad).toBe(false);
    }
  });
});

describe("remainingAsGoDuration", () => {
  it("writes the time left in whole seconds", () => {
    expect(remainingAsGoDuration(44_988)).toBe("44s");
    expect(remainingAsGoDuration(3_600_000)).toBe("3600s");
  });

  it("never rounds a live key down to no time at all", () => {
    expect(remainingAsGoDuration(400)).toBe("1s");
  });
});
