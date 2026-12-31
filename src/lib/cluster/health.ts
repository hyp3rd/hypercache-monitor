import type { Member } from "@/lib/api/mgmt";

export type HealthLevel = "good" | "warning" | "serious" | "critical";

export interface ClusterHealth {
  level: HealthLevel;
  /** One short sentence without a final period. */
  headline: string;
  /** What follows from it, or an empty string. */
  detail: string;
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function subject(ids: string[]): { text: string; verb: string } {
  return ids.length === 1
    ? { text: ids[0]!, verb: "is" }
    : { text: count(ids.length, "node"), verb: "are" };
}

/**
 * Sums up the member list as this node sees it. A member that was
 * decommissioned ("left") is not part of the cluster any more and does not
 * count either way.
 */
export function clusterHealth(
  members: readonly Member[],
  replication: number,
): ClusterHealth {
  const current = members.filter((m) => m.state !== "left");
  const ids = (state: Member["state"]) =>
    current.filter((m) => m.state === state).map((m) => m.id);

  const alive = ids("alive");
  const suspect = ids("suspect");
  const dead = ids("dead");
  const unknown = ids("unknown");
  const total = current.length;
  const aliveOfTotal = `${alive.length} of ${count(total, "node")} ${alive.length === 1 ? "is" : "are"} alive.`;

  if (alive.length === 0) {
    return {
      level: "critical",
      headline: total === 0 ? "The cluster has no members" : "No node is alive",
      detail: "",
    };
  }

  if (dead.length > 0) {
    const down = subject(dead);
    const also =
      suspect.length > 0
        ? ` ${subject(suspect).text} ${subject(suspect).verb} not answering heartbeats.`
        : "";
    return {
      level: "serious",
      headline: `${down.text} ${down.verb} down`,
      detail: `${aliveOfTotal} The cluster has taken ${dead.length === 1 ? "it" : "them"} off the ring and the remaining owners serve its keys.${also}`,
    };
  }

  if (suspect.length > 0) {
    const silent = subject(suspect);
    return {
      level: "warning",
      headline: `${silent.text} ${silent.verb} not answering heartbeats`,
      detail: `${aliveOfTotal} A suspect node stays on the ring until it answers again or is declared dead.`,
    };
  }

  if (unknown.length > 0) {
    const odd = subject(unknown);
    return {
      level: "warning",
      headline: `${odd.text} ${odd.verb} in a state this monitor does not know`,
      detail: aliveOfTotal,
    };
  }

  const headline =
    total === 1
      ? "The node is alive"
      : total === 2
        ? "Both nodes are alive"
        : `All ${total} nodes are alive`;

  if (total < replication) {
    return {
      level: "warning",
      headline,
      detail: `The cluster is set to keep ${count(replication, "copy", "copies")} of each key but has ${count(total, "node")}, so keys are kept in ${count(total, "copy", "copies")} instead of ${replication}.`,
    };
  }

  return { level: "good", headline, detail: "" };
}

/** Acknowledgements a write needs under quorum consistency. */
export function quorumOf(copies: number): number {
  return Math.floor(copies / 2) + 1;
}
