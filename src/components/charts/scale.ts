import type { RatePoint } from "@/lib/metrics/history";

// Axis tops that read cleanly, with the number of equal steps each is cut
// into.
const TOPS: ReadonlyArray<readonly [top: number, steps: number]> = [
  [1, 2],
  [1.5, 3],
  [2, 2],
  [3, 3],
  [4, 2],
  [5, 2],
  [6, 3],
  [8, 2],
  [10, 2],
];

const clean = (n: number) => Number(n.toPrecision(12));

/** A y-axis from zero to a round number at or above `maxValue`. */
export function niceScale(maxValue: number): { max: number; ticks: number[] } {
  if (!(maxValue > 0)) return { max: 1, ticks: [0, 0.5, 1] };

  const magnitude = 10 ** Math.floor(Math.log10(maxValue));
  const mantissa = maxValue / magnitude;
  const [top, steps] =
    TOPS.find(([candidate]) => candidate >= clean(mantissa)) ??
    TOPS[TOPS.length - 1]!;

  const max = clean(top * magnitude);
  return {
    max,
    ticks: Array.from({ length: steps + 1 }, (_, i) =>
      clean((max * i) / steps),
    ),
  };
}

/** An SVG path through the points, broken where a value is missing. */
export function linePath(
  points: readonly RatePoint[],
  x: (t: number) => number,
  y: (value: number) => number,
): string {
  let path = "";
  let drawing = false;
  for (const point of points) {
    if (point.rate === null) {
      drawing = false;
      continue;
    }
    path += `${drawing ? "L" : "M"}${round(x(point.t))} ${round(y(point.rate))}`;
    drawing = true;
  }
  return path;
}

const round = (n: number) => Math.round(n * 10) / 10;

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** An axis tick: in full below 10,000, compact from there. */
export function formatTick(value: number): string {
  if (value >= 10_000) return compact.format(value);
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(
    value,
  );
}
