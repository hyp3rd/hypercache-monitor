import { describe, expect, it } from "vitest";
import { ratio, recentlyActive } from "./derive";

describe("ratio", () => {
  it("divides", () => {
    // 1812 acknowledgements for 604 writes: three copies each.
    expect(ratio(1812, 604)).toBe(3);
  });

  it("is null when there is nothing to divide by", () => {
    expect(ratio(0, 0)).toBeNull();
    expect(ratio(5, 0)).toBeNull();
  });
});

describe("recentlyActive", () => {
  it("is true when any rate in the window is above zero", () => {
    expect(
      recentlyActive([
        { t: 1, rate: 0 },
        { t: 2, rate: 0.2 },
        { t: 3, rate: 0 },
      ]),
    ).toBe(true);
  });

  it("is false for a flat or unknown window", () => {
    expect(recentlyActive([])).toBe(false);
    expect(
      recentlyActive([
        { t: 1, rate: 0 },
        { t: 2, rate: null },
      ]),
    ).toBe(false);
  });
});
