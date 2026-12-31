"use client";

import { StatusIcon } from "@/components/status";
import { useCluster } from "@/lib/cluster/context";
import { clusterHealth } from "@/lib/cluster/health";
import { useMembers } from "@/lib/cluster/queries";
import { isFailing } from "@/lib/query/failing";
import Link from "next/link";
import { useStreaming } from "./live";

/** The cluster's state in the top bar of every screen. */
export function ClusterStatus() {
  const { id } = useCluster();
  const members = useMembers(id, useStreaming());

  // A failed refresh leaves the last answer in place; it must not go on
  // being shown as the current state.
  if (isFailing(members)) {
    return (
      <Link
        href="/"
        className="hover:bg-accent flex h-8 items-center gap-2 rounded-md px-2"
      >
        <StatusIcon level="critical" />
        <span>Unreachable</span>
      </Link>
    );
  }

  if (members.data === undefined) {
    return (
      <span className="text-muted-foreground flex h-8 items-center gap-2 px-2">
        <StatusIcon level="neutral" />
        <span>Connecting</span>
      </span>
    );
  }

  const { members: list, replication } = members.data;
  const health = clusterHealth(list, replication);
  const current = list.filter((m) => m.state !== "left");
  const alive = current.filter((m) => m.state === "alive").length;

  return (
    <Link
      href="/"
      title={health.headline}
      className="hover:bg-accent flex h-8 items-center gap-2 rounded-md px-2"
    >
      <StatusIcon level={health.level} />
      <span className="tabular whitespace-nowrap">
        {alive}/{current.length}
        <span className="max-sm:sr-only"> nodes alive</span>
      </span>
      <span className="sr-only">. {health.headline}.</span>
    </Link>
  );
}
