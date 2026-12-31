// Geometry of the ring drawing. A position is a fraction of a full turn:
// 0 is twelve o'clock and values grow clockwise, the way the hash space is
// usually drawn. Coordinates are relative to the center.

const OUTER_RADIUS = 172;
const INNER_RADIUS = 70;
const MAX_PITCH = 26;

/** The most nodes that still get a track each. */
export const MAX_TRACKS = 16;

const round = (n: number) => Math.round(n * 100) / 100 + 0;

export function pointAt(
  radius: number,
  position: number,
): { x: number; y: number } {
  const angle = position * 2 * Math.PI;
  return {
    x: round(radius * Math.sin(angle)),
    y: round(-radius * Math.cos(angle)),
  };
}

/** The path of an arc along a circle of the given radius. */
export function arcPath(radius: number, from: number, to: number): string {
  const r = round(radius);
  const start = pointAt(radius, from);
  if (to - from >= 1) {
    const half = pointAt(radius, from + 0.5);
    return `M${start.x} ${start.y}A${r} ${r} 0 0 1 ${half.x} ${half.y}A${r} ${r} 0 0 1 ${start.x} ${start.y}`;
  }
  const end = pointAt(radius, to);
  const large = to - from > 0.5 ? 1 : 0;
  return `M${start.x} ${start.y}A${r} ${r} 0 ${large} 1 ${end.x} ${end.y}`;
}

export interface Track {
  /** Radius of the track's center line. */
  radius: number;
  width: number;
}

/** Concentric tracks, the first outermost. */
export function trackLayout(count: number): Track[] {
  const pitch = Math.min(MAX_PITCH, (OUTER_RADIUS - INNER_RADIUS) / count);
  const gap = pitch > 12 ? 4 : 2;
  const width = pitch - gap;
  return Array.from({ length: count }, (_, i) => ({
    radius: OUTER_RADIUS - pitch * i - width / 2,
    width,
  }));
}

export const RING_OUTER_RADIUS = OUTER_RADIUS;
export const RING_INNER_RADIUS = INNER_RADIUS;
