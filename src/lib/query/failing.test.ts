import { describe, expect, it } from "vitest";
import { isFailing } from "./failing";

describe("isFailing", () => {
  it("is false before anything was tried and while all is well", () => {
    expect(
      isFailing({ isError: false, data: undefined, errorUpdateCount: 0 }),
    ).toBe(false);
    expect(isFailing({ isError: false, data: {}, errorUpdateCount: 0 })).toBe(
      false,
    );
  });

  it("is true once an attempt failed", () => {
    expect(
      isFailing({ isError: true, data: undefined, errorUpdateCount: 1 }),
    ).toBe(true);
    expect(isFailing({ isError: true, data: {}, errorUpdateCount: 3 })).toBe(
      true,
    );
  });

  it("stays true while the next attempt of a query that never succeeded is under way", () => {
    // TanStack Query puts such a query back to pending, without an error.
    expect(
      isFailing({ isError: false, data: undefined, errorUpdateCount: 2 }),
    ).toBe(true);
  });

  it("is false again after a success", () => {
    expect(isFailing({ isError: false, data: {}, errorUpdateCount: 2 })).toBe(
      false,
    );
  });
});
