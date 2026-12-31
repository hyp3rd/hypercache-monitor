"use client";

import { fetchKeyList } from "@/lib/api/keys-list";
import { fetchConfig, fetchDistMetrics, fetchStats } from "@/lib/api/metrics";
import { fetchMembers, fetchRing } from "@/lib/api/mgmt";
import { historyFor, type HistorySnapshot } from "@/lib/metrics/history";
import { queryKeys } from "@/lib/query/keys";
import { usePollInterval } from "@/lib/query/poll";
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";

/** How often the metrics are sampled while the page is visible. */
export const SAMPLE_INTERVAL_MS = 5_000;

const SLOW = { active: 30_000, idle: 120_000 };

// Queries that poll do not retry a failure: the next poll is the retry,
// and an error shown after one missed answer is what tells the operator
// promptly that the node has gone quiet.
const POLLED = { retry: false } as const;

/**
 * The member list. The cache also pushes it over the event stream (see
 * `useTopologyEvents`), which is what makes changes show at once. Polling
 * goes on beside it, more slowly: an open stream that has gone silent
 * looks the same as a quiet cluster, and only a failed request tells
 * the two apart.
 */
export function useMembers(clusterId: string, streaming = false) {
  const interval = usePollInterval(
    streaming
      ? { active: 10_000, idle: 60_000 }
      : { active: 5_000, idle: 60_000 },
  );
  return useQuery({
    queryKey: queryKeys.members(clusterId),
    queryFn: () => fetchMembers(clusterId),
    refetchInterval: interval,
    ...POLLED,
  });
}

export function useRing(clusterId: string) {
  const interval = usePollInterval(SLOW);
  return useQuery({
    queryKey: queryKeys.ring(clusterId),
    queryFn: () => fetchRing(clusterId),
    refetchInterval: interval,
    ...POLLED,
  });
}

export function useConfig(clusterId: string) {
  const interval = usePollInterval(SLOW);
  return useQuery({
    queryKey: queryKeys.config(clusterId),
    queryFn: () => fetchConfig(clusterId),
    refetchInterval: interval,
    ...POLLED,
  });
}

export function useStats(clusterId: string) {
  const interval = usePollInterval({ active: 10_000, idle: 60_000 });
  return useQuery({
    queryKey: queryKeys.stats(clusterId),
    queryFn: () => fetchStats(clusterId),
    refetchInterval: interval,
    ...POLLED,
  });
}

export function useDistMetrics(clusterId: string) {
  const interval = usePollInterval({
    active: SAMPLE_INTERVAL_MS,
    idle: 30_000,
  });
  return useQuery({
    queryKey: queryKeys.distMetrics(clusterId),
    queryFn: () => fetchDistMetrics(clusterId),
    refetchInterval: interval,
    ...POLLED,
  });
}

/**
 * How many keys the cluster holds, from a one-key page of the key list.
 * `partialNodes` names members that did not answer, in which case the
 * count is a lower bound.
 */
export function useKeyCount(clusterId: string) {
  const interval = usePollInterval({ active: 15_000, idle: 120_000 });
  return useQuery({
    queryKey: queryKeys.keyCount(clusterId),
    queryFn: async () => {
      const page = await fetchKeyList(clusterId, { limit: 1 });
      return { total: page.totalMatched, partialNodes: page.partialNodes };
    },
    refetchInterval: interval,
    ...POLLED,
  });
}

export function useMetricHistory(clusterId: string): HistorySnapshot {
  const history = historyFor(clusterId);
  return useSyncExternalStore(
    history.subscribe,
    history.getSnapshot,
    history.getSnapshot,
  );
}
