"use client";

import { createContext, use, type ReactNode } from "react";

export interface ActiveCluster {
  id: string;
  name: string;
  /** The signed-in identity's scopes on this cluster. */
  scopes: readonly string[];
}

const ClusterContext = createContext<ActiveCluster | null>(null);

export function ClusterProvider({
  cluster,
  children,
}: {
  cluster: ActiveCluster;
  children: ReactNode;
}) {
  return <ClusterContext value={cluster}>{children}</ClusterContext>;
}

/** The cluster of the current session. */
export function useCluster(): ActiveCluster {
  const cluster = use(ClusterContext);
  if (cluster === null) {
    throw new Error("useCluster needs a ClusterProvider above it");
  }
  return cluster;
}
