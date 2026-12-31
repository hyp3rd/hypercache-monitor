// How numbers, sizes and durations are written across the app.

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function decimal(value: number, digits: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatCount(value: number): string {
  return integer.format(value);
}

/** A rate per second. Null, a rate not known yet, is an en dash. */
export function formatRate(perSecond: number | null): string {
  if (perSecond === null) return "–";
  if (perSecond === 0) return "0/s";
  if (perSecond < 0.01) return "<0.01/s";
  if (perSecond < 1) return `${decimal(perSecond, 2)}/s`;
  if (perSecond < 10) return `${decimal(perSecond, 1)}/s`;
  return `${integer.format(perSecond)}/s`;
}

/** A fraction between 0 and 1 as a percentage. */
export function formatPercent(fraction: number, digits = 1): string {
  return `${decimal(fraction * 100, digits)}%`;
}

const BYTE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB"] as const;

export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? integer.format(value) : decimal(value, 1)} ${BYTE_UNITS[unit]}`;
}

/** How long something took, from nanoseconds. */
export function formatNanos(nanos: number): string {
  if (nanos === 0) return "0";
  if (nanos < 1_000) return `${integer.format(nanos)} ns`;
  if (nanos < 1_000_000) return `${short(nanos / 1_000)} µs`;
  if (nanos < 1_000_000_000) return `${short(nanos / 1_000_000)} ms`;
  return `${short(nanos / 1_000_000_000)} s`;
}

function short(value: number): string {
  return value < 10 ? decimal(value, 1) : integer.format(value);
}

const SPANS = [
  ["d", 86_400_000],
  ["h", 3_600_000],
  ["min", 60_000],
  ["s", 1_000],
] as const;

/** A length of time in its two largest units, from milliseconds. */
export function formatDuration(ms: number): string {
  if (ms < 1_000) return "under 1 s";
  const parts: string[] = [];
  let rest = ms;
  for (const [unit, size] of SPANS) {
    const whole = Math.floor(rest / size);
    rest -= whole * size;
    if (whole > 0) parts.push(`${whole} ${unit}`);
    else if (parts.length > 0) break;
    if (parts.length === 2) break;
  }
  return parts.join(" ");
}

const GO_UNITS: Record<string, string> = {
  h: "h",
  m: "min",
  s: "s",
  ms: "ms",
  us: "µs",
  µs: "µs",
  ns: "ns",
};

/** Rewrites a Go duration such as `1h30m0s` as `1 h 30 min`. */
export function formatGoDuration(duration: string): string {
  const parts = [...duration.matchAll(/(\d+(?:\.\d+)?)(h|ms|us|µs|ns|m|s)/g)];
  if (parts.length === 0 || parts.map((p) => p[0]).join("") !== duration) {
    return duration;
  }
  const shown = parts.filter((p) => Number(p[1]) !== 0);
  if (shown.length === 0) return "0 s";
  return shown.map((p) => `${p[1]} ${GO_UNITS[p[2]!]}`).join(" ");
}

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const dateTime = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** A time of day, as `14:03:27`. */
export function formatClock(time: number | Date): string {
  return clock.format(time);
}

/** A date and time in the viewer's time zone. */
export function formatDateTime(time: number | Date): string {
  return dateTime.format(time);
}

/**
 * A message from the cache or the proxy as a sentence. They arrive in the
 * lower-case style of error strings, without a final period.
 */
export function asSentence(message: string): string {
  const text = message.trim();
  if (text === "") return "";
  const capitalized = text[0]!.toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}
