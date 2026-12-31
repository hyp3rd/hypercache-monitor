"use client";

import { useCluster } from "@/lib/cluster/context";
import { useDistMetrics } from "@/lib/cluster/queries";
import { historyFor } from "@/lib/metrics/history";
import { useTopologyEvents } from "@/lib/topology/use-topology-events";
import { createContext, use, useEffect, type ReactNode } from "react";

const StreamingContext = createContext(false);

/**
 * Keeps the active cluster's data live on every screen: follows the member
 * event stream and samples the metrics into the shared history.
 */
export function LiveCluster({ children }: { children: ReactNode }) {
  const { id } = useCluster();
  const { connected } = useTopologyEvents(id);
  const metrics = useDistMetrics(id);

  useEffect(() => {
    if (metrics.data !== undefined) {
      historyFor(id).record(metrics.data.values, metrics.dataUpdatedAt);
    }
  }, [id, metrics.data, metrics.dataUpdatedAt]);

  return <StreamingContext value={connected}>{children}</StreamingContext>;
}

/** Whether member changes are arriving over the event stream. */
export function useStreaming(): boolean {
  return use(StreamingContext);
}
