// What the monitor knows about each number in the cache's `/dist/metrics`
// answer. Names are the cache's own (the fields of `DistMetrics` in
// `pkg/backend/dist_memory.go`); the explanations follow its metric
// descriptions.

export type MetricKind =
  /** Grows for the life of the node; shown as a total and a rate. */
  | "counter"
  /** A current value. */
  | "gauge"
  /** Nanoseconds the last run took. */
  | "duration"
  /** A current size in bytes. */
  | "bytes";

export const METRIC_GROUPS = [
  { id: "requests", label: "Request routing" },
  { id: "writes", label: "Writes and replication" },
  { id: "repair", label: "Repair and anti-entropy" },
  { id: "handoff", label: "Hinted handoff" },
  { id: "membership", label: "Membership and failure detection" },
  { id: "rebalance", label: "Rebalancing" },
  { id: "eviction", label: "Eviction" },
  { id: "chaos", label: "Fault injection" },
] as const;

export type MetricGroupId = (typeof METRIC_GROUPS)[number]["id"];

export interface MetricSpec {
  name: string;
  label: string;
  group: MetricGroupId;
  kind: MetricKind;
  help: string;
  /** A counter whose growth means something went wrong. */
  trouble?: true;
}

const spec = <const N extends string>(
  name: N,
  group: MetricGroupId,
  kind: MetricKind,
  label: string,
  help: string,
  trouble?: true,
): MetricSpec & { name: N } => ({
  name,
  label,
  group,
  kind,
  help,
  ...(trouble ? { trouble } : {}),
});

export const METRICS = [
  spec(
    "ForwardGet",
    "requests",
    "counter",
    "Reads forwarded",
    "Reads this node passed on to an owner of the key.",
  ),
  spec(
    "ForwardSet",
    "requests",
    "counter",
    "Writes forwarded",
    "Writes this node passed on to the key's primary owner.",
  ),
  spec(
    "ForwardRemove",
    "requests",
    "counter",
    "Deletes forwarded",
    "Deletes this node passed on to the key's primary owner.",
  ),
  spec(
    "ReplicaGetMiss",
    "requests",
    "counter",
    "Replica misses",
    "Reads that found an owner without a key another owner holds.",
  ),
  spec(
    "ReadPrimaryPromote",
    "requests",
    "counter",
    "Reads moved to the next owner",
    "Reads answered by the next owner because the primary was unreachable.",
    true,
  ),
  spec(
    "RefusedClusterTooSmall",
    "requests",
    "counter",
    "Refused, cluster too small",
    "Reads, writes and deletes not coordinated because this node saw fewer members than its minimum cluster size.",
    true,
  ),

  spec(
    "WriteAttempts",
    "writes",
    "counter",
    "Writes coordinated",
    "Writes this node coordinated as primary.",
  ),
  spec(
    "WriteAcks",
    "writes",
    "counter",
    "Write acknowledgements",
    "Copies confirmed for those writes, the primary's own included.",
  ),
  spec(
    "WriteQuorumFailures",
    "writes",
    "counter",
    "Quorum failures",
    "Writes that did not reach the number of acknowledgements their consistency level needs.",
    true,
  ),
  spec(
    "WriteForwardPromotion",
    "writes",
    "counter",
    "Writes taken over",
    "Forwarded writes this node applied itself because the primary was unreachable.",
    true,
  ),
  spec(
    "WriteApplyRefused",
    "writes",
    "counter",
    "Writes refused, not an owner",
    "Forwarded writes and deletes refused because this node does not own the key: the sender's view of the ring differed.",
    true,
  ),
  spec(
    "ReplicaFanoutSet",
    "writes",
    "counter",
    "Replica writes sent",
    "Copies of a write sent to the other owners.",
  ),
  spec(
    "ReplicaFanoutRemove",
    "writes",
    "counter",
    "Replica deletes sent",
    "Copies of a delete sent to the other owners.",
  ),
  spec(
    "VersionConflicts",
    "writes",
    "counter",
    "Version conflicts",
    "Times a later version replaced an earlier one of the same key.",
  ),
  spec(
    "VersionTieBreaks",
    "writes",
    "counter",
    "Version ties",
    "Conflicts between equal versions, decided by the writing node's ID.",
  ),

  spec(
    "ReadRepair",
    "repair",
    "counter",
    "Read repairs",
    "Stale or missing copies corrected after a read noticed them.",
  ),
  spec(
    "ReadRepairBatched",
    "repair",
    "counter",
    "Read repairs, batched",
    "The part of read repairs sent through the background batcher.",
  ),
  spec(
    "ReadRepairCoalesced",
    "repair",
    "counter",
    "Read repairs, merged",
    "Repairs skipped because one for the same key and peer was already queued.",
  ),
  spec(
    "MerkleSyncs",
    "repair",
    "counter",
    "Anti-entropy rounds",
    "Completed comparisons with a peer, including those that found nothing to fix.",
  ),
  spec(
    "MerkleKeysPulled",
    "repair",
    "counter",
    "Keys pulled by anti-entropy",
    "Keys copied from a peer because the comparison found them missing or stale here.",
  ),
  spec(
    "AutoSyncLoops",
    "repair",
    "counter",
    "Anti-entropy ticks",
    "Runs of the periodic anti-entropy loop.",
  ),
  spec(
    "AutoSyncCleanTicks",
    "repair",
    "counter",
    "Clean anti-entropy ticks",
    "Ticks in which every peer was already in sync.",
  ),
  spec(
    "AutoSyncBackoffFactor",
    "repair",
    "gauge",
    "Anti-entropy backoff",
    "How much the loop currently slows itself down after clean ticks. 1 means no backoff.",
  ),
  spec(
    "LastAutoSyncNanos",
    "repair",
    "duration",
    "Last anti-entropy tick",
    "How long the most recent tick took.",
  ),
  spec(
    "MerkleBuildNanos",
    "repair",
    "duration",
    "Last tree build",
    "How long the most recent Merkle tree build took.",
  ),
  spec(
    "MerkleDiffNanos",
    "repair",
    "duration",
    "Last tree comparison",
    "How long the most recent comparison of two trees took.",
  ),
  spec(
    "MerkleFetchNanos",
    "repair",
    "duration",
    "Last tree fetch",
    "How long it took to fetch the most recent tree from a peer.",
  ),
  spec(
    "TombstonesActive",
    "repair",
    "gauge",
    "Tombstones held",
    "Deletion markers this node still keeps so a delete is not undone by an older copy.",
  ),
  spec(
    "TombstonesPurged",
    "repair",
    "counter",
    "Tombstones purged",
    "Deletion markers removed after their retention passed.",
  ),

  spec(
    "HintedQueued",
    "handoff",
    "counter",
    "Hints queued",
    "Writes kept for an owner that could not be reached, to deliver when it returns.",
  ),
  spec(
    "HintedReplayed",
    "handoff",
    "counter",
    "Hints delivered",
    "Kept writes delivered to their owner.",
  ),
  spec(
    "HintedExpired",
    "handoff",
    "counter",
    "Hints expired",
    "Kept writes given up on because the owner stayed away too long.",
    true,
  ),
  spec(
    "HintedDropped",
    "handoff",
    "counter",
    "Hints refused, node queue full",
    "Writes not kept because the queue for that owner was full.",
    true,
  ),
  spec(
    "HintedGlobalDropped",
    "handoff",
    "counter",
    "Hints refused, all queues full",
    "Writes not kept because the total hint count or size was at its limit.",
    true,
  ),
  spec(
    "HintedBytes",
    "handoff",
    "bytes",
    "Hints held",
    "Approximate size of the writes currently waiting for delivery.",
  ),
  spec(
    "MigrationHintQueued",
    "handoff",
    "counter",
    "Migration hints queued",
    "The part of queued hints created while moving keys to a new owner.",
  ),
  spec(
    "MigrationHintReplayed",
    "handoff",
    "counter",
    "Migration hints delivered",
    "Migration hints delivered to their owner.",
  ),
  spec(
    "MigrationHintExpired",
    "handoff",
    "counter",
    "Migration hints expired",
    "Migration hints given up on before delivery.",
    true,
  ),
  spec(
    "MigrationHintDropped",
    "handoff",
    "counter",
    "Migration hints dropped",
    "Migration hints lost to a delivery error or a full queue.",
    true,
  ),
  spec(
    "MigrationHintLastAgeNanos",
    "handoff",
    "duration",
    "Last migration hint waited",
    "How long the most recently delivered migration hint sat in the queue.",
  ),

  spec(
    "MembersAlive",
    "membership",
    "gauge",
    "Members alive",
    "Members this node currently sees as alive.",
  ),
  spec(
    "MembersSuspect",
    "membership",
    "gauge",
    "Members suspect",
    "Members this node currently suspects of being down.",
  ),
  spec(
    "MembersDead",
    "membership",
    "gauge",
    "Members dead",
    "Members this node currently holds as dead.",
  ),
  spec(
    "MembersLeft",
    "membership",
    "gauge",
    "Members decommissioned",
    "Members that left for good and are still remembered.",
  ),
  spec(
    "MembershipVersion",
    "membership",
    "gauge",
    "Membership version",
    "Rises by one with every change to the member list.",
  ),
  spec(
    "HeartbeatSuccess",
    "membership",
    "counter",
    "Heartbeats answered",
    "Probes of other members that got an answer.",
  ),
  spec(
    "HeartbeatFailure",
    "membership",
    "counter",
    "Heartbeats missed",
    "Probes of other members that got no answer.",
    true,
  ),
  spec(
    "IndirectProbeSuccess",
    "membership",
    "counter",
    "Indirect probes answered",
    "Probes relayed through another member that reached the target.",
  ),
  spec(
    "IndirectProbeFailure",
    "membership",
    "counter",
    "Indirect probes missed",
    "Relayed probes that confirmed the target is unreachable.",
    true,
  ),
  spec(
    "IndirectProbeRefuted",
    "membership",
    "counter",
    "Suspicions refuted",
    "A direct probe failed but a relayed one succeeded: the problem was on this node's side of the network.",
    true,
  ),
  spec(
    "NodesSuspect",
    "membership",
    "counter",
    "Marked suspect",
    "Times a member was marked suspect.",
    true,
  ),
  spec(
    "NodesDead",
    "membership",
    "counter",
    "Declared dead",
    "Members declared dead and taken off the ring.",
    true,
  ),
  spec(
    "NodesRemoved",
    "membership",
    "counter",
    "Dead members forgotten",
    "Dead members dropped from the list after their retention passed.",
  ),
  spec(
    "Drains",
    "membership",
    "counter",
    "Drains",
    "Times this node was put into draining. 0 or 1 in normal use.",
  ),

  spec(
    "RebalanceScans",
    "rebalance",
    "counter",
    "Rebalance scans",
    "Walks over this node's keys looking for ones that belong elsewhere.",
  ),
  spec(
    "RebalanceBatches",
    "rebalance",
    "counter",
    "Rebalance batches",
    "Batches of keys sent to their new owners.",
  ),
  spec(
    "RebalancedKeys",
    "rebalance",
    "counter",
    "Keys moved",
    "Keys sent to a new owner.",
  ),
  spec(
    "RebalancedPrimary",
    "rebalance",
    "counter",
    "Keys with a new primary",
    "Keys whose primary owner changed.",
  ),
  spec(
    "RebalancedReplicaDiff",
    "rebalance",
    "counter",
    "Keys sent to new replicas",
    "Keys pushed to owners that were newly added as replicas.",
  ),
  spec(
    "RebalanceThrottle",
    "rebalance",
    "counter",
    "Rebalance throttled",
    "Times the rebalancer waited because its concurrency limit was reached.",
  ),
  spec(
    "RebalanceReplicaDiffThrottle",
    "rebalance",
    "counter",
    "Replica scans cut short",
    "Replica scans that stopped early at their per-tick limit.",
  ),
  spec(
    "RebalanceLastNanos",
    "rebalance",
    "duration",
    "Last rebalance pass",
    "How long the most recent pass took.",
  ),

  spec(
    "Evictions",
    "eviction",
    "counter",
    "Items evicted",
    "Items this node removed to stay within its capacity.",
  ),
  spec(
    "EvictionsFromPeers",
    "eviction",
    "counter",
    "Evictions followed",
    "Items dropped here because another owner evicted them.",
  ),

  spec(
    "ChaosDrops",
    "chaos",
    "counter",
    "Calls dropped on purpose",
    "Calls between nodes dropped by fault injection. Zero unless it is switched on for a test.",
    true,
  ),
  spec(
    "ChaosLatencies",
    "chaos",
    "counter",
    "Calls delayed on purpose",
    "Calls between nodes delayed by fault injection. Zero unless it is switched on for a test.",
    true,
  ),
] as const;

export type DistMetricName = (typeof METRICS)[number]["name"];

export const DIST_METRIC_NAMES: readonly DistMetricName[] = METRICS.map(
  (m) => m.name,
);

const byName = new Map<string, MetricSpec>(METRICS.map((m) => [m.name, m]));

export function metricSpec(name: string): MetricSpec | undefined {
  return byName.get(name);
}

/** The known metrics of a group, in catalog order. */
export function metricsInGroup(group: MetricGroupId): MetricSpec[] {
  return METRICS.filter((m) => m.group === group);
}
