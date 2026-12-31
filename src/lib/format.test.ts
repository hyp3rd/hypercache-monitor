import { describe, expect, it } from "vitest";
import {
  asSentence,
  formatBytes,
  formatCount,
  formatDuration,
  formatGoDuration,
  formatNanos,
  formatPercent,
  formatRate,
} from "./format";

describe("formatCount", () => {
  it("groups thousands", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(1234567)).toBe("1,234,567");
  });
});

describe("formatRate", () => {
  it("shows a dash while the rate is not known", () => {
    expect(formatRate(null)).toBe("–");
  });

  it("keeps small rates readable", () => {
    expect(formatRate(0)).toBe("0/s");
    expect(formatRate(0.004)).toBe("<0.01/s");
    expect(formatRate(0.25)).toBe("0.25/s");
    expect(formatRate(3.21)).toBe("3.2/s");
    expect(formatRate(48.6)).toBe("49/s");
    expect(formatRate(12500)).toBe("12,500/s");
  });
});

describe("formatPercent", () => {
  it("formats a fraction", () => {
    expect(formatPercent(0.198)).toBe("19.8%");
    expect(formatPercent(1)).toBe("100%");
    expect(formatPercent(0.00197, 2)).toBe("0.2%");
    expect(formatPercent(0)).toBe("0%");
  });
});

describe("formatBytes", () => {
  it("uses binary units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1,023 B");
    expect(formatBytes(1536)).toBe("1.5 KiB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5 MiB");
  });
});

describe("formatNanos", () => {
  it("picks the unit that keeps the number short", () => {
    expect(formatNanos(0)).toBe("0");
    expect(formatNanos(209)).toBe("209 ns");
    expect(formatNanos(209_500)).toBe("210 µs");
    expect(formatNanos(5_808_333)).toBe("5.8 ms");
    expect(formatNanos(2_400_000_000)).toBe("2.4 s");
  });
});

describe("formatDuration", () => {
  it("writes milliseconds as up to two units", () => {
    expect(formatDuration(450)).toBe("under 1 s");
    expect(formatDuration(44_988)).toBe("44 s");
    expect(formatDuration(125_000)).toBe("2 min 5 s");
    expect(formatDuration(3_600_000)).toBe("1 h");
    expect(formatDuration(93_784_000)).toBe("1 d 2 h");
  });
});

describe("formatGoDuration", () => {
  it("drops the zero parts Go prints", () => {
    expect(formatGoDuration("10m0s")).toBe("10 min");
    expect(formatGoDuration("30m0s")).toBe("30 min");
    expect(formatGoDuration("1h30m0s")).toBe("1 h 30 min");
    expect(formatGoDuration("45s")).toBe("45 s");
    expect(formatGoDuration("500ms")).toBe("500 ms");
    expect(formatGoDuration("0s")).toBe("0 s");
  });

  it("returns what it cannot read unchanged", () => {
    expect(formatGoDuration("soon")).toBe("soon");
  });
});

describe("asSentence", () => {
  it("capitalizes a message and ends it with a period", () => {
    expect(asSentence("key not found")).toBe("Key not found.");
    expect(asSentence("the cache did not answer within 8 seconds")).toBe(
      "The cache did not answer within 8 seconds.",
    );
  });

  it("leaves a finished sentence alone", () => {
    expect(asSentence("Already fine.")).toBe("Already fine.");
    expect(asSentence("Really?")).toBe("Really?");
    expect(asSentence("")).toBe("");
  });
});
