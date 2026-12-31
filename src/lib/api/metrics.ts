import { DIST_METRIC_NAMES, type DistMetricName } from "@/lib/metrics/catalog";
import { z } from "zod";
import { fetchMgmt } from "./mgmt";

// The management listener's `/config`, `/stats` and `/dist/metrics`.

// `replication` and `virtualNodesPerNode` are present only when the
// backend is distributed.
export const configSchema = z.object({
  capacity: z.number().int().nonnegative(),
  allocation: z.number().int().nonnegative(),
  maxCacheSize: z.number().int().nonnegative(),
  // Go durations, such as "10m0s".
  evictionInterval: z.string(),
  expirationInterval: z.string(),
  evictionAlgorithm: z.string(),
  replication: z.number().int().positive().optional(),
  virtualNodesPerNode: z.number().int().positive().optional(),
});
export type CacheConfig = z.infer<typeof configSchema>;

// One entry of `/stats`: a counter, a gauge or a timing the cache records
// as it runs, with the summary of its samples. The cache also sends the
// samples themselves under `Values`, which the monitor has no use for.
// Timings are in nanoseconds; sums of them may be beyond 2^53 and lose
// their last digits here, which does not matter for display.
export const STAT_KINDS = ["counter", "gauge", "timing"] as const;
export type StatKind = (typeof STAT_KINDS)[number] | "unknown";

export const statSchema = z
  .object({
    Kind: z
      .enum(STAT_KINDS)
      .or(z.string().transform((): StatKind => "unknown"))
      .default("unknown"),
    Value: z.number().optional(),
    Mean: z.number(),
    Median: z.number(),
    Min: z.number(),
    Max: z.number(),
    Count: z.number().int().nonnegative(),
    Sum: z.number(),
    Variance: z.number(),
  })
  .transform((s) => ({
    kind: s.Kind,
    /** The latest value, or null from a cache that does not send one. */
    value: s.Value ?? null,
    mean: s.Mean,
    median: s.Median,
    min: s.Min,
    max: s.Max,
    count: s.Count,
    sum: s.Sum,
    variance: s.Variance,
  }));
export type Stat = z.infer<typeof statSchema>;

export const statsSchema = z.record(z.string(), statSchema);
export type Stats = z.infer<typeof statsSchema>;

export interface DistMetrics {
  /**
   * Every number of the answer under the cache's own field name. Known
   * metrics are always present; one the cache did not send reads zero and
   * is listed in `missing`.
   */
  values: Record<DistMetricName, number> & Record<string, number>;
  /** Empty when the last anti-entropy tick succeeded. */
  lastAutoSyncError: string;
  /** Known metrics that this cache does not report. */
  missing: DistMetricName[];
}

export { DIST_METRIC_NAMES };

// Tolerant in both directions, so that a monitor and a cache of different
// versions still work together: a metric the cache does not send is named
// in `missing`, and one this monitor has no name for is kept as it is.
export const distMetricsSchema = z
  .record(z.string(), z.unknown())
  .transform((raw, ctx): DistMetrics => {
    const values: Record<string, number> = {};
    const missing: DistMetricName[] = [];

    for (const [name, value] of Object.entries(raw)) {
      if (typeof value === "number") values[name] = value;
    }

    for (const name of DIST_METRIC_NAMES) {
      const value = raw[name];
      if (value === undefined) {
        values[name] = 0;
        missing.push(name);
      } else if (typeof value !== "number" || !(value >= 0)) {
        ctx.addIssue({
          code: "custom",
          path: [name],
          message: `expected a number that is not negative, got ${JSON.stringify(value)}`,
        });
      }
    }

    const lastError = raw["LastAutoSyncError"];

    return {
      values: values as DistMetrics["values"],
      lastAutoSyncError: typeof lastError === "string" ? lastError : "",
      missing,
    };
  });

export function fetchConfig(
  clusterId: string,
  init?: RequestInit,
): Promise<CacheConfig> {
  return fetchMgmt(clusterId, "config", configSchema, init);
}

export function fetchStats(
  clusterId: string,
  init?: RequestInit,
): Promise<Stats> {
  return fetchMgmt(clusterId, "stats", statsSchema, init);
}

export function fetchDistMetrics(
  clusterId: string,
  init?: RequestInit,
): Promise<DistMetrics> {
  return fetchMgmt(clusterId, "dist/metrics", distMetricsSchema, init);
}
