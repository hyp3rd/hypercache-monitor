import { describe, expect, it } from "vitest";
import { arcPath, pointAt, trackLayout } from "./geometry";

describe("pointAt", () => {
  it("starts at twelve o'clock and goes clockwise", () => {
    expect(pointAt(100, 0)).toEqual({ x: 0, y: -100 });
    expect(pointAt(100, 0.25).x).toBeCloseTo(100);
    expect(pointAt(100, 0.25).y).toBeCloseTo(0);
    expect(pointAt(100, 0.5).y).toBeCloseTo(100);
    expect(pointAt(100, 0.75).x).toBeCloseTo(-100);
  });
});

describe("arcPath", () => {
  it("draws a quarter as one short arc", () => {
    expect(arcPath(100, 0, 0.25)).toBe("M0 -100A100 100 0 0 1 100 0");
  });

  it("sets the large-arc flag past half a turn", () => {
    expect(arcPath(100, 0, 0.75)).toBe("M0 -100A100 100 0 1 1 -100 0");
  });

  it("draws the full circle as two halves, since an arc cannot end where it starts", () => {
    expect(arcPath(100, 0, 1)).toBe(
      "M0 -100A100 100 0 0 1 0 100A100 100 0 0 1 0 -100",
    );
  });
});

describe("trackLayout", () => {
  it("stacks tracks from the outside in, with a gap between them", () => {
    const tracks = trackLayout(5);
    expect(tracks).toHaveLength(5);
    for (let i = 1; i < tracks.length; i++) {
      const outer = tracks[i - 1]!;
      const inner = tracks[i]!;
      const gap =
        outer.radius - outer.width / 2 - (inner.radius + inner.width / 2);
      expect(gap).toBeGreaterThanOrEqual(2);
    }
  });

  it("does not make a single track thicker than the cap", () => {
    expect(trackLayout(1)[0]!.width).toBeLessThanOrEqual(22);
  });

  it("keeps every track outside the center", () => {
    const tracks = trackLayout(16);
    const innermost = tracks[tracks.length - 1]!;
    expect(innermost.radius - innermost.width / 2).toBeGreaterThanOrEqual(70);
    expect(innermost.width).toBeGreaterThanOrEqual(3);
  });
});
