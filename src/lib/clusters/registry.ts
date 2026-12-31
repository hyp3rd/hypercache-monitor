import { serverEnv } from "@/env/server";
import { unwatchFile, watchFile } from "node:fs";
import "server-only";
import { DEFAULT_CLUSTER_ID, loadClusters } from "./loader";
import type { Cluster } from "./types";

// The clusters this server knows, reloaded when the YAML file changes.
//
// The file is polled with `fs.watchFile` rather than watched with
// `fs.watch`, which misses a change made by putting a new file in place
// of the old one, as editors and Kubernetes ConfigMap updates do. A
// reload that fails keeps the last good list: a typo in the file must
// not take the monitor down.

// `next build` evaluates this module to collect page data, and an image
// is built without its runtime configuration. The registry is empty
// during the build; a running server loads it when it starts.
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

let current: Record<string, Cluster> = isBuildPhase
  ? {}
  : loadClusters({
      clustersPath: serverEnv.HYPERCACHE_MONITOR_CLUSTERS,
      apiUrl: serverEnv.HYPERCACHE_API_URL,
      mgmtUrl: serverEnv.HYPERCACHE_MGMT_URL,
    });

// How often the file is checked for changes.
const WATCH_INTERVAL_MS = 2000;

interface WatcherSlot {
  path: string;
}

declare global {
  // In development Next evaluates this module again on every edit, while
  // `globalThis` survives. Remembering the watched path here keeps each
  // evaluation from adding another watcher.
  var __hypercacheClustersWatcher: WatcherSlot | undefined;
}

if (!isBuildPhase && serverEnv.HYPERCACHE_MONITOR_CLUSTERS) {
  startWatching(serverEnv.HYPERCACHE_MONITOR_CLUSTERS);
}

function startWatching(path: string): void {
  const existing = globalThis.__hypercacheClustersWatcher;
  if (existing !== undefined) {
    if (existing.path === path) {
      return;
    }
    unwatchFile(existing.path);
  }

  watchFile(
    path,
    { interval: WATCH_INTERVAL_MS, persistent: false },
    (curr, prev) => {
      // The callback also runs when the file was only read.
      if (curr.mtimeMs === prev.mtimeMs) {
        return;
      }
      reloadClusters(path);
    },
  );

  globalThis.__hypercacheClustersWatcher = { path };
}

function reloadClusters(path: string): void {
  let next: Record<string, Cluster>;
  try {
    next = loadClusters({
      clustersPath: path,
      // Only a registry that came from a file is watched.
      apiUrl: undefined,
      mgmtUrl: undefined,
    });
  } catch (err) {
    // Keep serving the last good list.
    console.error(
      `[clusters] reload failed for ${path}; keeping previous registry. cause: ${(err as Error).message}`,
    );
    return;
  }
  current = next;
  console.info(
    `[clusters] reloaded ${Object.keys(next).length} cluster(s) from ${path}`,
  );
}

export function getCluster(id: string): Cluster | undefined {
  return current[id];
}

export function listClusters(): Cluster[] {
  return Object.values(current);
}

/** For tests: reloads from a path without a file watcher. */
export function __test_reloadFromPath(path: string): void {
  reloadClusters(path);
}

/**
 * For tests: swaps in a list of clusters and returns a function that
 * puts the previous one back.
 */
export function __test_setRegistry(next: Record<string, Cluster>): () => void {
  const prev = current;
  current = next;
  return () => {
    current = prev;
  };
}

export { DEFAULT_CLUSTER_ID };
