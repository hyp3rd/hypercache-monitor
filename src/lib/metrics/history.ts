// The last few minutes of a cluster's metrics, kept in the page's memory.
// The cache reports running totals only; a rate is the difference between
// two samples. One history per cluster is shared by every screen, so it
// keeps filling while the operator moves between them.

export interface RatePoint {
  /** When the sample was taken, in milliseconds since the epoch. */
  t: number;
  /** Change per second since the previous sample; null across a reset. */
  rate: number | null;
}

export interface MetricSeries {
  /** The most recent value. */
  value: number;
  /** The most recent rate, or null when it cannot be told yet. */
  rate: number | null;
  rates: RatePoint[];
}

export interface HistorySnapshot {
  samples: number;
  /** When the most recent sample was taken, or null without one. */
  at: number | null;
  series(name: string): MetricSeries;
}

export interface MetricHistory {
  record(values: Readonly<Record<string, number>>, t: number): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): HistorySnapshot;
}

/** Fifteen minutes at one sample every five seconds. */
export const HISTORY_CAPACITY = 180;

interface Sample {
  t: number;
  values: Readonly<Record<string, number>>;
}

const EMPTY_SERIES: MetricSeries = { value: 0, rate: null, rates: [] };

function snapshotOf(samples: readonly Sample[]): HistorySnapshot {
  const memo = new Map<string, MetricSeries>();

  const compute = (name: string): MetricSeries => {
    const last = samples[samples.length - 1];
    if (last === undefined) return EMPTY_SERIES;

    const rates: RatePoint[] = [];
    for (let i = 1; i < samples.length; i++) {
      const before = samples[i - 1]!;
      const after = samples[i]!;
      const from = before.values[name];
      const to = after.values[name];
      // A total that went down means the node restarted in between.
      const rate =
        from === undefined || to === undefined || to < from
          ? null
          : ((to - from) * 1000) / (after.t - before.t);
      rates.push({ t: after.t, rate });
    }

    return {
      value: last.values[name] ?? 0,
      rate: rates[rates.length - 1]?.rate ?? null,
      rates,
    };
  };

  return {
    samples: samples.length,
    at: samples[samples.length - 1]?.t ?? null,
    series(name) {
      let series = memo.get(name);
      if (series === undefined) {
        series = compute(name);
        memo.set(name, series);
      }
      return series;
    },
  };
}

function createHistory(capacity: number): MetricHistory {
  const samples: Sample[] = [];
  const listeners = new Set<() => void>();
  let snapshot = snapshotOf(samples);

  return {
    record(values, t) {
      const last = samples[samples.length - 1];
      if (last !== undefined && t <= last.t) return;
      samples.push({ t, values });
      if (samples.length > capacity) samples.shift();
      snapshot = snapshotOf(samples);
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
  };
}

const histories = new Map<string, MetricHistory>();

/** The history of one cluster, created on first use. */
export function historyFor(
  clusterId: string,
  capacity = HISTORY_CAPACITY,
): MetricHistory {
  let history = histories.get(clusterId);
  if (history === undefined) {
    history = createHistory(capacity);
    histories.set(clusterId, history);
  }
  return history;
}
