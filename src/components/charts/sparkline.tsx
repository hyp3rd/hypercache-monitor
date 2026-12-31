import type { RatePoint } from "@/lib/metrics/history";
import { linePath } from "./scale";

const WIDTH = 96;
const HEIGHT = 22;
const PAD = 3;

/**
 * The recent shape of one rate, scaled to its own peak. It shows whether
 * something is happening; the numbers beside it say how much.
 */
export function Sparkline({ points }: { points: readonly RatePoint[] }) {
  if (points.length < 2) {
    return (
      <svg
        width={WIDTH}
        height={HEIGHT}
        aria-hidden
      />
    );
  }

  const peak = Math.max(...points.map((p) => p.rate ?? 0));
  const t0 = points[0]!.t;
  const t1 = points[points.length - 1]!.t;
  const x = (t: number) =>
    PAD + ((t - t0) / Math.max(t1 - t0, 1)) * (WIDTH - 2 * PAD);
  const y = (value: number) =>
    HEIGHT - PAD - (peak > 0 ? value / peak : 0) * (HEIGHT - 2 * PAD);

  const lastRate = points[points.length - 1]!.rate;

  return (
    <svg
      width={WIDTH}
      height={HEIGHT}
      aria-hidden
      className="block"
    >
      <path
        d={linePath(points, x, y)}
        fill="none"
        stroke="var(--faint)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {lastRate !== null ? (
        <circle
          cx={x(t1)}
          cy={y(lastRate)}
          r="2.5"
          fill="var(--data)"
        />
      ) : null}
    </svg>
  );
}
