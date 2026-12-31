import type { MemberState } from "@/lib/api/mgmt";
import type { HealthLevel } from "@/lib/cluster/health";
import { cn } from "@/lib/utils";

export type StatusLevel = HealthLevel | "neutral";

// Each level has its own shape as well as its own color, so the two never
// have to be told apart by hue alone.
const SHAPES: Record<
  StatusLevel,
  { fill: string; glyph: string; shape: string }
> = {
  good: {
    fill: "var(--good)",
    glyph: "#ffffff",
    shape: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Z",
  },
  warning: {
    fill: "var(--warning)",
    glyph: "#0b0b0b",
    shape: "M8 1.2 15.4 14.2H.6L8 1.2Z",
  },
  serious: {
    fill: "var(--serious)",
    glyph: "#0b0b0b",
    shape: "M8 .8 15.2 8 8 15.2.8 8 8 .8Z",
  },
  critical: {
    fill: "var(--critical)",
    glyph: "#ffffff",
    shape: "M5 1h6l4 4v6l-4 4H5l-4-4V5l4-4Z",
  },
  neutral: {
    fill: "var(--faint)",
    glyph: "#ffffff",
    shape: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Z",
  },
};

const GLYPHS: Record<StatusLevel, string> = {
  good: "M4.6 8.2 7 10.6l4.4-4.8",
  warning: "M8 5.6v4M8 11.9v.1",
  serious: "M8 4.6v4.2M8 11v.1",
  critical: "M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8",
  neutral: "M5 8h6",
};

export function StatusIcon({
  level,
  size = 16,
  className,
}: {
  level: StatusLevel;
  size?: number;
  className?: string;
}) {
  const { fill, glyph, shape } = SHAPES[level];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden
      className={cn("shrink-0", className)}
    >
      <path
        d={shape}
        fill={fill}
      />
      <path
        d={GLYPHS[level]}
        fill="none"
        stroke={glyph}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const MEMBER_STATE: Record<MemberState, { level: StatusLevel; label: string }> =
  {
    alive: { level: "good", label: "Alive" },
    suspect: { level: "warning", label: "Suspect" },
    dead: { level: "critical", label: "Dead" },
    left: { level: "neutral", label: "Left" },
    unknown: { level: "neutral", label: "Unknown" },
  };

export function memberStateLevel(state: MemberState): StatusLevel {
  return MEMBER_STATE[state].level;
}

/** A member's state as an icon and a word. */
export function MemberStateLabel({
  state,
  className,
}: {
  state: MemberState;
  className?: string;
}) {
  const { level, label } = MEMBER_STATE[state];
  return (
    <span
      data-state={state}
      className={cn("inline-flex items-center gap-1.5", className)}
    >
      <StatusIcon
        level={level}
        size={14}
      />
      {label}
    </span>
  );
}
