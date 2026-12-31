"use client";

import { formatClock, formatRate } from "@/lib/format";
import type { RatePoint } from "@/lib/metrics/history";
import { useElementWidth } from "@/lib/use-element-width";
import { cn } from "@/lib/utils";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatTick, linePath, niceScale } from "./scale";

export interface ChartSeries {
  id: string;
  label: string;
  /** A CSS color; use the series tokens. */
  color: string;
  points: readonly RatePoint[];
}

const MARGIN = { top: 8, right: 10, bottom: 22, left: 38 };

/** Colors for up to four series, in their fixed order. */
export const SERIES_COLORS = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
] as const;

/**
 * Rates over the last minutes, one line per series, all on one axis. The
 * pointer or the arrow keys move a crosshair that reads out every series
 * at that moment; the legend gives the current values without it.
 */
export function TimeChart({
  title,
  series,
  height = 168,
  className,
}: {
  title: string;
  series: readonly ChartSeries[];
  height?: number;
  className?: string;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const times = series[0]?.points.map((p) => p.t) ?? [];
  const last = times.length - 1;
  const ready = width > 0 && times.length >= 2;

  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 1);
  const plotHeight = height - MARGIN.top - MARGIN.bottom;
  const t0 = times[0] ?? 0;
  const t1 = times[last] ?? 1;
  const peak = Math.max(
    0,
    ...series.flatMap((s) => s.points.map((p) => p.rate ?? 0)),
  );
  const scale = niceScale(peak);

  const x = (t: number) =>
    MARGIN.left + ((t - t0) / Math.max(t1 - t0, 1)) * plotWidth;
  const y = (value: number) =>
    MARGIN.top + plotHeight - (value / scale.max) * plotHeight;

  function nearest(clientX: number, left: number): number {
    const t = t0 + ((clientX - left - MARGIN.left) / plotWidth) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < times.length; i++) {
      if (Math.abs(times[i]! - t) < Math.abs(times[best]! - t)) best = i;
    }
    return best;
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!ready) return;
    setActive(
      nearest(event.clientX, event.currentTarget.getBoundingClientRect().left),
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!ready) return;
    const current = active ?? last;
    const next =
      event.key === "ArrowLeft"
        ? Math.max(current - 1, 0)
        : event.key === "ArrowRight"
          ? Math.min(current + 1, last)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next !== null) {
      event.preventDefault();
      setActive(next);
    } else if (event.key === "Escape") {
      setActive(null);
    }
  }

  const activeT = active !== null ? times[active] : undefined;

  return (
    <figure className={cn("min-w-0", className)}>
      <figcaption className="mb-2 flex items-baseline justify-between gap-3">
        <span className="font-medium">{title}</span>
        {series.length === 1 ? (
          <span className="tabular font-medium">
            {formatRate(series[0]!.points.at(-1)?.rate ?? null)}
          </span>
        ) : null}
      </figcaption>

      <div
        ref={ref}
        role="group"
        tabIndex={0}
        aria-label={`${title}. Use the left and right arrow keys to read earlier values.`}
        className="relative rounded-md outline-offset-4"
        style={{ height }}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
      >
        {ready ? (
          <svg
            width={width}
            height={height}
            aria-hidden
            className="block"
          >
            {scale.ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={tick === 0 ? "var(--axis)" : "var(--grid)"}
                />
                <text
                  x={MARGIN.left - 6}
                  y={y(tick)}
                  textAnchor="end"
                  dominantBaseline="central"
                  className="fill-muted-foreground tabular text-[11px]"
                >
                  {formatTick(tick)}
                </text>
              </g>
            ))}

            <text
              x={MARGIN.left}
              y={height - 5}
              className="fill-muted-foreground tabular text-[11px]"
            >
              {formatClock(t0)}
            </text>
            <text
              x={width - MARGIN.right}
              y={height - 5}
              textAnchor="end"
              className="fill-muted-foreground tabular text-[11px]"
            >
              {formatClock(t1)}
            </text>

            {series.map((s) => (
              <path
                key={s.id}
                d={linePath(s.points, x, y)}
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

            {activeT !== undefined ? (
              <g>
                <line
                  x1={x(activeT)}
                  x2={x(activeT)}
                  y1={MARGIN.top}
                  y2={MARGIN.top + plotHeight}
                  stroke="var(--faint)"
                />
                {series.map((s) => {
                  const rate = s.points[active!]?.rate;
                  return rate === null || rate === undefined ? null : (
                    <circle
                      key={s.id}
                      cx={x(activeT)}
                      cy={y(rate)}
                      r="4"
                      fill={s.color}
                      stroke="var(--card)"
                      strokeWidth="2"
                    />
                  );
                })}
              </g>
            ) : null}
          </svg>
        ) : (
          <p className="text-muted-foreground flex h-full items-center justify-center">
            {width > 0 ? "Collecting the first samples" : null}
          </p>
        )}

        {ready && activeT !== undefined ? (
          <div
            role="status"
            className="bg-popover pointer-events-none absolute top-1 z-10 min-w-36 rounded-md border px-2.5 py-1.5 text-[0.8125rem] shadow-md"
            style={
              x(activeT) > width / 2
                ? { right: width - x(activeT) + 10 }
                : { left: x(activeT) + 10 }
            }
          >
            <p className="text-muted-foreground tabular">
              {formatClock(activeT)}
            </p>
            {series.map((s) => (
              <p
                key={s.id}
                className="flex items-center gap-1.5 whitespace-nowrap"
              >
                <span
                  aria-hidden
                  className="h-0.5 w-3 rounded-full"
                  style={{ background: s.color }}
                />
                <span className="tabular font-semibold">
                  {formatRate(s.points[active!]?.rate ?? null)}
                </span>
                <span className="text-muted-foreground">{s.label}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {series.length > 1 ? (
        <ul className="text-muted-foreground mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[0.8125rem]">
          {series.map((s) => (
            <li
              key={s.id}
              className="flex items-center gap-1.5"
            >
              <span
                aria-hidden
                className="h-0.5 w-3 rounded-full"
                style={{ background: s.color }}
              />
              {s.label}
              <span className="text-foreground tabular font-medium">
                {formatRate(s.points.at(-1)?.rate ?? null)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </figure>
  );
}
