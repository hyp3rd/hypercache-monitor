import { describe, expect, it } from "vitest";
import {
  configSchema,
  DIST_METRIC_NAMES,
  distMetricsSchema,
  statsSchema,
} from "./metrics";

describe("configSchema", () => {
  it("parses the single-node minimal shape (no dist fields)", () => {
    const wire = {
      capacity: 1000,
      allocation: 12345,
      maxCacheSize: 0,
      evictionInterval: "30s",
      expirationInterval: "5m0s",
      evictionAlgorithm: "lru",
    };
    const parsed = configSchema.parse(wire);
    expect(parsed.capacity).toBe(1000);
    expect(parsed.replication).toBeUndefined();
    expect(parsed.virtualNodesPerNode).toBeUndefined();
  });

  it("parses the distributed shape with replication + vnodes", () => {
    const parsed = configSchema.parse({
      capacity: 5000,
      allocation: 67890,
      maxCacheSize: 1024 * 1024,
      evictionInterval: "1m0s",
      expirationInterval: "10m0s",
      evictionAlgorithm: "lfu",
      replication: 3,
      virtualNodesPerNode: 64,
    });
    expect(parsed.replication).toBe(3);
    expect(parsed.virtualNodesPerNode).toBe(64);
  });

  it("rejects negative allocation", () => {
    expect(() =>
      configSchema.parse({
        capacity: 100,
        allocation: -1,
        maxCacheSize: 0,
        evictionInterval: "30s",
        expirationInterval: "5m",
        evictionAlgorithm: "lru",
      }),
    ).toThrow();
  });
});

describe("statsSchema", () => {
  it("parses a populated dynamic-keys map", () => {
    const wire = {
      "cache.get": {
        Mean: 1.5,
        Median: 1,
        Min: 0,
        Max: 5,
        Count: 100,
        Sum: 150,
        Variance: 0.25,
      },
      "cache.set": {
        Mean: 2.1,
        Median: 2,
        Min: 1,
        Max: 8,
        Count: 50,
        Sum: 105,
        Variance: 0.5,
      },
    };
    const parsed = statsSchema.parse(wire);
    expect(Object.keys(parsed)).toEqual(["cache.get", "cache.set"]);
    expect(parsed["cache.get"]?.mean).toBe(1.5);
  });

  it("reads the kind and the current value of an entry", () => {
    const parsed = statsSchema.parse({
      item_count: {
        Kind: "gauge",
        Value: 185,
        Mean: 185,
        Median: 0,
        Min: 185,
        Max: 185,
        Count: 1,
        Sum: 185,
        Variance: 0,
      },
      expiration_loop_duration: {
        Kind: "timing",
        Value: 255750,
        Values: [255750],
        Mean: 255750,
        Median: 255750,
        Min: 255750,
        Max: 255750,
        Count: 1,
        Sum: 255750,
        Variance: 0,
      },
    });
    expect(parsed["item_count"]).toMatchObject({ kind: "gauge", value: 185 });
    expect(parsed["expiration_loop_duration"]).toMatchObject({
      kind: "timing",
      value: 255750,
      mean: 255750,
      count: 1,
    });
  });

  it("reads an entry of a cache that sends no kind as unknown", () => {
    const parsed = statsSchema.parse({
      "cache.get": {
        Mean: 1.5,
        Median: 1,
        Min: 0,
        Max: 9,
        Count: 4,
        Sum: 6,
        Variance: 0.2,
      },
    });
    expect(parsed["cache.get"]).toMatchObject({
      kind: "unknown",
      value: null,
      max: 9,
    });
  });

  it("parses an empty map (no metrics registered yet)", () => {
    expect(statsSchema.parse({})).toEqual({});
  });

  it("accepts Min/Max/Sum beyond 2^53 (Go int64 nanosecond durations)", () => {
    // `eviction_loop_duration` and friends carry int64 nanos that
    // routinely exceed JavaScript's safe-integer range. The wire
    // shape is what the cache returns; we accept the precision
    // loss rather than rejecting the parse. Regression guard
    // against re-tightening `Min`/`Max`/`Sum` to `.int()`.
    const wire = {
      eviction_loop_duration: {
        Mean: 1_500_000.5,
        Median: 1_400_000,
        Min: 9_223_372_036_854_775_000, // > 2^53
        Max: 9_223_372_036_854_775_807, // int64 max
        Count: 1_000_000,
        Sum: -9_223_372_036_854_775_000, // counter overflow surface (still parses)
        Variance: 1.5e12,
      },
    };
    expect(() => statsSchema.parse(wire)).not.toThrow();
  });
});

// One node's answer from a five-node cluster.
const wire = {
  ForwardGet: 6,
  ForwardSet: 484,
  ForwardRemove: 3,
  ReplicaFanoutSet: 1430,
  ReplicaFanoutRemove: 8,
  ReadRepair: 0,
  ReadRepairBatched: 0,
  ReadRepairCoalesced: 0,
  ReplicaGetMiss: 0,
  HeartbeatSuccess: 1624,
  HeartbeatFailure: 0,
  IndirectProbeSuccess: 0,
  IndirectProbeFailure: 0,
  IndirectProbeRefuted: 0,
  Drains: 0,
  NodesSuspect: 0,
  NodesDead: 0,
  NodesRemoved: 0,
  VersionConflicts: 0,
  VersionTieBreaks: 0,
  ReadPrimaryPromote: 0,
  HintedQueued: 0,
  HintedReplayed: 0,
  HintedExpired: 0,
  HintedDropped: 0,
  HintedGlobalDropped: 0,
  HintedBytes: 0,
  MigrationHintQueued: 0,
  MigrationHintReplayed: 0,
  MigrationHintExpired: 0,
  MigrationHintDropped: 0,
  MigrationHintLastAgeNanos: 0,
  MerkleSyncs: 54,
  MerkleKeysPulled: 0,
  MerkleBuildNanos: 209500,
  MerkleDiffNanos: 209,
  MerkleFetchNanos: 934584,
  AutoSyncLoops: 13,
  LastAutoSyncNanos: 5808333,
  LastAutoSyncError: "",
  AutoSyncCleanTicks: 0,
  AutoSyncBackoffFactor: 0,
  ChaosDrops: 0,
  ChaosLatencies: 0,
  TombstonesActive: 4,
  TombstonesPurged: 0,
  Evictions: 0,
  EvictionsFromPeers: 0,
  WriteQuorumFailures: 0,
  RefusedClusterTooSmall: 0,
  WriteAcks: 1812,
  WriteAttempts: 604,
  WriteForwardPromotion: 0,
  WriteApplyRefused: 0,
  RebalancedKeys: 0,
  RebalanceBatches: 0,
  RebalanceThrottle: 0,
  RebalanceLastNanos: 127583,
  RebalanceScans: 6,
  RebalancedReplicaDiff: 0,
  RebalanceReplicaDiffThrottle: 0,
  RebalancedPrimary: 0,
  MembershipVersion: 9,
  MembersAlive: 5,
  MembersSuspect: 0,
  MembersDead: 0,
  MembersLeft: 0,
};

describe("distMetricsSchema", () => {
  it("keeps every number under the cache's own name", () => {
    const parsed = distMetricsSchema.parse(wire);
    expect(parsed.values.ForwardSet).toBe(484);
    expect(parsed.values.WriteAcks).toBe(1812);
    expect(parsed.values.Evictions).toBe(0);
    expect(parsed.values.MembersLeft).toBe(0);
    expect(parsed.lastAutoSyncError).toBe("");
    expect(parsed.missing).toEqual([]);
  });

  it("knows every metric the cache reports today", () => {
    const known = new Set<string>(DIST_METRIC_NAMES);
    const numeric = Object.entries(wire)
      .filter(([, value]) => typeof value === "number")
      .map(([name]) => name);
    expect(numeric.filter((name) => !known.has(name))).toEqual([]);
  });

  it("names a metric the cache does not report and reads it as zero", () => {
    const older = Object.fromEntries(
      Object.entries(wire).filter(
        ([name]) => name !== "Evictions" && name !== "RebalanceScans",
      ),
    );
    const parsed = distMetricsSchema.parse(older);
    expect(parsed.missing.toSorted()).toEqual(["Evictions", "RebalanceScans"]);
    expect(parsed.values.Evictions).toBe(0);
  });

  it("keeps a metric this version has no name for", () => {
    const parsed = distMetricsSchema.parse({ ...wire, GossipRounds: 7 });
    expect(parsed.values["GossipRounds"]).toBe(7);
    expect(parsed.missing).toEqual([]);
  });

  it("keeps the last anti-entropy error", () => {
    const parsed = distMetricsSchema.parse({
      ...wire,
      LastAutoSyncError: "merkle peer 192.0.2.5:7950 unreachable",
    });
    expect(parsed.lastAutoSyncError).toBe(
      "merkle peer 192.0.2.5:7950 unreachable",
    );
  });

  it("rejects a negative or non-numeric value for a known metric", () => {
    expect(
      distMetricsSchema.safeParse({ ...wire, ForwardGet: -1 }).success,
    ).toBe(false);
    expect(
      distMetricsSchema.safeParse({ ...wire, ForwardGet: "12" }).success,
    ).toBe(false);
  });
});
