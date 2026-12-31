"use client";

import { runChunked, type ChunkProgress } from "@/lib/bulk/chunk";
import { useCluster } from "@/lib/cluster/context";
import { queryKeys } from "@/lib/query/keys";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

export interface BatchRun<TResult> {
  results: TResult[];
  progress: ChunkProgress | null;
  running: boolean;
  /** Why the run ended early, when it failed. */
  error: string | null;
  stopped: boolean;
  start: () => void;
  stop: () => void;
}

/**
 * Runs a batch in requests of 1,000 items, collecting results as they
 * arrive. A run can be stopped between requests; what was done stays done.
 */
export function useBatchRun<TItem, TResult>(
  items: readonly TItem[],
  send: (clusterId: string, chunk: TItem[]) => Promise<TResult[]>,
  { changesData }: { changesData: boolean },
): BatchRun<TResult> {
  const { id: clusterId } = useCluster();
  const queryClient = useQueryClient();
  const [results, setResults] = useState<TResult[]>([]);
  const [progress, setProgress] = useState<ChunkProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const abort = useRef<AbortController | null>(null);

  // Leaving the screen ends the run after the request in flight. Nothing
  // could show its results or stop it any more.
  useEffect(() => () => abort.current?.abort(), []);

  async function start() {
    if (running || items.length === 0) return;
    const controller = new AbortController();
    abort.current = controller;
    setResults([]);
    setProgress(null);
    setError(null);
    setStopped(false);
    setRunning(true);

    try {
      const outcome = await runChunked({
        items,
        fetcher: (chunk) => send(clusterId, chunk),
        onChunkResults: (rows) => setResults((prev) => prev.concat(rows)),
        onProgress: setProgress,
        signal: controller.signal,
      });
      setStopped(!outcome.completed);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
      if (changesData) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.cluster(clusterId),
        });
      }
    }
  }

  return {
    results,
    progress,
    running,
    error,
    stopped,
    start: () => void start(),
    stop: () => abort.current?.abort(),
  };
}
