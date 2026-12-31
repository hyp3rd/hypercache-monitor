import type { RatePoint } from "./history";

/** `part / whole`, or null when the whole is zero. */
export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

/** Whether a counter moved at any point of the window. */
export function recentlyActive(rates: readonly RatePoint[]): boolean {
  return rates.some((point) => point.rate !== null && point.rate > 0);
}
