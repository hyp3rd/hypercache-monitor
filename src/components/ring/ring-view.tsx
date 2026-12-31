"use client";

import { nodeArcs, type RingModel } from "@/lib/ring/model";
import { cn } from "@/lib/utils";
import { useMemo, type ReactNode } from "react";
import {
  arcPath,
  MAX_TRACKS,
  pointAt,
  RING_INNER_RADIUS,
  RING_OUTER_RADIUS,
  trackLayout,
} from "./geometry";

export interface KeyLookup {
  key: string;
  /** Where the key's hash falls, as a fraction of the ring. */
  position: number;
  owners: string[];
}

interface RingViewProps {
  ring: RingModel;
  /** The node whose track stands out, from a hover or a focused table row. */
  focus: string | null;
  onFocus: (nodeId: string | null) => void;
  lookup: KeyLookup | null;
  /** Nodes on the ring that are not alive; drawn without color. */
  offline: ReadonlySet<string>;
  /** Shown in the middle of the ring. */
  children: ReactNode;
  className?: string;
}

// The first byte of the hash at each quarter turn.
const AXIS = [
  { position: 0, label: "00" },
  { position: 0.25, label: "40" },
  { position: 0.5, label: "80" },
  { position: 0.75, label: "c0" },
] as const;

/**
 * The hash ring with one track per node. A track is solid where its node
 * is the primary owner of that slice of the hash space and tinted where it
 * holds a replica; empty stretches are slices the node has no copy of.
 * Tracks are in node order, the first outermost.
 */
export function RingView({
  ring,
  focus,
  onFocus,
  lookup,
  offline,
  children,
  className,
}: RingViewProps) {
  // Past MAX_TRACKS the tracks would be hairlines: draw one node at a time.
  const single = ring.nodes.length > MAX_TRACKS;
  const shown = useMemo(
    () =>
      single
        ? [focus ?? lookup?.owners[0] ?? ring.nodes[0]!].filter(Boolean)
        : ring.nodes,
    [single, focus, lookup, ring.nodes],
  );

  const tracks = useMemo(() => {
    const layout = trackLayout(shown.length);
    return shown.map((id, index) => {
      const { radius, width } = layout[index]!;
      const paths = { primary: "", replica: "" };
      for (const arc of nodeArcs(ring, id)) {
        paths[arc.role] += arcPath(radius, arc.from, arc.to);
      }
      return { id, radius, width, ...paths };
    });
  }, [ring, shown]);

  const emphasized =
    focus !== null ? [focus] : lookup !== null ? lookup.owners : null;

  return (
    <div className={cn("relative aspect-square w-full", className)}>
      <svg
        viewBox="-200 -200 400 400"
        role="img"
        aria-label={`Hash ring of ${ring.nodes.length} nodes. The node table lists each node's share.`}
        className="size-full"
        onPointerLeave={() => onFocus(null)}
      >
        {AXIS.map(({ position, label }) => {
          const inner = pointAt(RING_OUTER_RADIUS + 3, position);
          const outer = pointAt(RING_OUTER_RADIUS + 8, position);
          const text = pointAt(RING_OUTER_RADIUS + 18, position);
          return (
            <g key={label}>
              <line
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke="var(--axis)"
              />
              <text
                x={text.x}
                y={text.y}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-muted-foreground font-mono text-[10px]"
              >
                {label}
              </text>
            </g>
          );
        })}

        {tracks.map((track) => {
          const dimmed = emphasized !== null && !emphasized.includes(track.id);
          const isOffline = offline.has(track.id);
          return (
            <g
              key={track.id}
              data-node={track.id}
              fill="none"
              strokeWidth={track.width}
              className={cn(
                "transition-opacity duration-150",
                dimmed && "opacity-25",
              )}
              onPointerEnter={() => onFocus(track.id)}
            >
              <circle
                r={track.radius}
                stroke="var(--muted)"
              />
              <path
                d={track.replica}
                stroke={isOffline ? "var(--line-strong)" : "var(--data-soft)"}
              />
              <path
                d={track.primary}
                stroke={isOffline ? "var(--faint)" : "var(--data)"}
              />
            </g>
          );
        })}

        {lookup !== null ? (
          <KeyNeedle
            position={lookup.position}
            crossings={tracks
              .filter((track) => lookup.owners.includes(track.id))
              .map((track) => track.radius)}
          />
        ) : null}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="pointer-events-auto flex aspect-square w-[32%] flex-col items-center justify-center text-center">
          {children}
        </div>
      </div>
    </div>
  );
}

function KeyNeedle({
  position,
  crossings,
}: {
  position: number;
  crossings: number[];
}) {
  const from = pointAt(RING_INNER_RADIUS - 4, position);
  const to = pointAt(RING_OUTER_RADIUS + 4, position);
  return (
    <g data-testid="key-needle">
      <line
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        stroke="var(--card)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <line
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        stroke="var(--foreground)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {crossings.map((radius) => {
        const at = pointAt(radius, position);
        return (
          <circle
            key={radius}
            cx={at.x}
            cy={at.y}
            r="4"
            fill="var(--foreground)"
            stroke="var(--card)"
            strokeWidth="2"
          />
        );
      })}
    </g>
  );
}

/** What the two tones of a track mean. */
export function RingLegend({ className }: { className?: string }) {
  return (
    <ul
      className={cn(
        "text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem]",
        className,
      )}
    >
      <li className="flex items-center gap-1.5">
        <span
          aria-hidden
          className="bg-data h-2.5 w-4 rounded-sm"
        />
        Primary owner
      </li>
      <li className="flex items-center gap-1.5">
        <span
          aria-hidden
          className="bg-data-soft h-2.5 w-4 rounded-sm"
        />
        Replica
      </li>
    </ul>
  );
}
