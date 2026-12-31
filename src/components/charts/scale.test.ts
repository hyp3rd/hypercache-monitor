import { describe, expect, it } from "vitest";
import { linePath, niceScale } from "./scale";

describe("niceScale", () => {
  it("rounds the top up to a clean number with a few even steps", () => {
    expect(niceScale(0)).toEqual({ max: 1, ticks: [0, 0.5, 1] });
    expect(niceScale(0.37)).toEqual({ max: 0.4, ticks: [0, 0.2, 0.4] });
    expect(niceScale(7)).toEqual({ max: 8, ticks: [0, 4, 8] });
    expect(niceScale(48)).toEqual({ max: 50, ticks: [0, 25, 50] });
    expect(niceScale(1230)).toEqual({ max: 1500, ticks: [0, 500, 1000, 1500] });
  });

  it("never puts the top below the largest value", () => {
    for (const value of [0.011, 0.9, 1, 3.3, 9.99, 61, 250, 999, 12345]) {
      const { max, ticks } = niceScale(value);
      expect(max).toBeGreaterThanOrEqual(value);
      expect(ticks[ticks.length - 1]).toBe(max);
      expect(ticks.length).toBeLessThanOrEqual(4);
    }
  });
});

describe("linePath", () => {
  const x = (t: number) => t;
  const y = (v: number) => 100 - v;

  it("joins consecutive points", () => {
    expect(
      linePath(
        [
          { t: 0, rate: 10 },
          { t: 5, rate: 20 },
        ],
        x,
        y,
      ),
    ).toBe("M0 90L5 80");
  });

  it("breaks the line where a value is missing", () => {
    expect(
      linePath(
        [
          { t: 0, rate: 10 },
          { t: 5, rate: null },
          { t: 10, rate: 30 },
          { t: 15, rate: 40 },
        ],
        x,
        y,
      ),
    ).toBe("M0 90M10 70L15 60");
  });

  it("is empty without points", () => {
    expect(linePath([], x, y)).toBe("");
  });
});
