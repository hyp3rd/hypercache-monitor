// Every query key starts with the cluster, so switching cluster never shows
// another cluster's data.
export const queryKeys = {
  cluster: (clusterId: string) => ["cluster", clusterId] as const,
  members: (clusterId: string) => ["cluster", clusterId, "members"] as const,
  ring: (clusterId: string) => ["cluster", clusterId, "ring"] as const,
  config: (clusterId: string) => ["cluster", clusterId, "config"] as const,
  stats: (clusterId: string) => ["cluster", clusterId, "stats"] as const,
  distMetrics: (clusterId: string) =>
    ["cluster", clusterId, "dist-metrics"] as const,
  keyCount: (clusterId: string) => ["cluster", clusterId, "key-count"] as const,
  keyList: (clusterId: string, pattern: string) =>
    ["cluster", clusterId, "key-list", pattern] as const,
  key: (clusterId: string, key: string) =>
    ["cluster", clusterId, "key", key] as const,
  keyOwners: (clusterId: string, key: string) =>
    ["cluster", clusterId, "key-owners", key] as const,
} as const;
