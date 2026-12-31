"use client";

import {
  SERIES_COLORS,
  TimeChart,
  type ChartSeries,
} from "@/components/charts/time-chart";
import {
  ErrorNote,
  Fact,
  Facts,
  Notice,
  Page,
  PageHeader,
  Panel,
  Section,
} from "@/components/page";
import {
  RingLegend,
  RingView,
  type KeyLookup,
} from "@/components/ring/ring-view";
import { useStreaming } from "@/components/shell/live";
import { MemberStateLabel, StatusIcon } from "@/components/status";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Member } from "@/lib/api/mgmt";
import { useCluster } from "@/lib/cluster/context";
import { clusterHealth, quorumOf } from "@/lib/cluster/health";
import {
  useConfig,
  useKeyCount,
  useMembers,
  useMetricHistory,
  useRing,
} from "@/lib/cluster/queries";
import {
  asSentence,
  formatClock,
  formatCount,
  formatGoDuration,
  formatPercent,
} from "@/lib/format";
import { isFailing } from "@/lib/query/failing";
import { queryKeys } from "@/lib/query/keys";
import { buildRing, keyHash, type RingModel } from "@/lib/ring/model";
import { cn } from "@/lib/utils";
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Route } from "next";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";

export function ClusterOverview() {
  const { id: clusterId } = useCluster();
  const members = useMembers(clusterId, useStreaming());
  const ring = useRing(clusterId);
  const queryClient = useQueryClient();

  // A change in membership moves vnodes; fetch the ring again right away
  // instead of waiting for its next poll.
  const membership = members.data?.members
    .map((m) => `${m.id}:${m.state}`)
    .join(",");
  const lastMembership = useRef(membership);
  useEffect(() => {
    if (
      lastMembership.current !== undefined &&
      lastMembership.current !== membership
    ) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.ring(clusterId),
      });
    }
    lastMembership.current = membership;
  }, [membership, clusterId, queryClient]);

  const model = useMemo(
    () =>
      ring.data && members.data
        ? buildRing(ring.data.vnodes, members.data.replication)
        : null,
    [ring.data, members.data],
  );

  const [hovered, setHovered] = useState<string | null>(null);
  const [pinnedId, setPinned] = useState<string | null>(null);
  // A pinned node that has left the ring is no longer pinned: there is
  // nothing to highlight, and its row has no button to release it.
  const pinned =
    pinnedId !== null && model?.share.has(pinnedId) ? pinnedId : null;
  const focus = hovered ?? pinned;

  const failing = isFailing(members);

  if (failing && members.data === undefined) {
    return (
      <Page>
        <PageHeader title="Cluster" />
        <ErrorNote
          title="The cluster does not answer"
          error={
            members.error ??
            "Trying again every few seconds. Check the cluster's addresses if this goes on."
          }
          onRetry={() => void members.refetch()}
        />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader title="Cluster" />

      <div className="space-y-8">
        {failing ? (
          <ErrorNote
            title="The cluster stopped answering"
            error={`${asSentence(members.error?.message ?? "")} Below is the last state it reported, at ${formatClock(members.dataUpdatedAt)}.`.trim()}
            onRetry={() => void members.refetch()}
          />
        ) : (
          <Health
            members={members.data?.members}
            replication={members.data?.replication}
          />
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <RingPanel
            model={model}
            error={ring.isError ? ring.error : null}
            members={members.data?.members ?? []}
            virtualNodes={ring.data?.count}
            focus={focus}
            onFocus={setHovered}
          />
          <div className="space-y-6">
            <NodeTable
              members={members.data?.members}
              model={model}
              focus={focus}
              pinned={pinned}
              onHover={setHovered}
              onPin={setPinned}
            />
            <Settings
              copies={model?.copies}
              nodes={model?.nodes.length}
              virtualNodes={members.data?.virtualNodes}
            />
          </div>
        </div>

        <Activity />
      </div>
    </Page>
  );
}

function Health({
  members,
  replication,
}: {
  members: Member[] | undefined;
  replication: number | undefined;
}) {
  if (members === undefined || replication === undefined) {
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-lg">
        <StatusIcon
          level="neutral"
          size={20}
        />
        Reading the member list
      </p>
    );
  }

  const health = clusterHealth(members, replication);
  return (
    <div
      aria-live="polite"
      data-level={health.level}
      className="flex items-start gap-2.5"
    >
      <StatusIcon
        level={health.level}
        size={20}
        className="mt-1"
      />
      <div>
        <p className="text-lg font-medium">{health.headline}</p>
        {health.detail ? (
          <p className="text-muted-foreground max-w-[75ch]">{health.detail}</p>
        ) : null}
      </div>
    </div>
  );
}

function RingPanel({
  model,
  error,
  members,
  virtualNodes,
  focus,
  onFocus,
}: {
  model: RingModel | null;
  error: unknown;
  members: Member[];
  virtualNodes: number | undefined;
  focus: string | null;
  onFocus: (id: string | null) => void;
}) {
  const inputId = useId();
  const [text, setText] = useState("");
  const key = useDeferredValue(text.trim());

  const lookup = useMemo<KeyLookup | null>(() => {
    if (model === null || key === "") return null;
    const { hash, position } = keyHash(key);
    return { key, position, owners: model.ownersOf(hash) };
  }, [model, key]);

  const offline = useMemo(
    () => new Set(members.filter((m) => m.state !== "alive").map((m) => m.id)),
    [members],
  );

  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">Hash ring</h2>
        <RingLegend />
      </div>

      {model === null ? (
        error ? (
          <ErrorNote
            title="The ring could not be read"
            error={error}
            className="my-4 border-0 px-0"
          />
        ) : (
          <div className="aspect-square w-full" />
        )
      ) : model.nodes.length === 0 ? (
        <p className="text-muted-foreground py-16 text-center">
          No node is on the ring.
        </p>
      ) : (
        <RingView
          ring={model}
          focus={focus}
          onFocus={onFocus}
          lookup={lookup}
          offline={offline}
          className="mx-auto max-w-[26rem]"
        >
          <RingCenter
            model={model}
            focus={focus}
            lookup={lookup}
            virtualNodes={virtualNodes}
          />
        </RingView>
      )}

      <div className="mt-2">
        <Label
          htmlFor={inputId}
          className="mb-1.5"
        >
          Find a key on the ring
        </Label>
        <div className="flex gap-2">
          <Input
            id={inputId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="user:0042"
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
          />
          {lookup !== null ? (
            <Link
              href={`/keys?key=${encodeURIComponent(lookup.key)}` as Route}
              className="hover:bg-accent flex shrink-0 items-center rounded-md border px-3 font-medium"
            >
              Open key
            </Link>
          ) : null}
        </div>
        <p
          className="text-muted-foreground mt-1.5 min-h-10 text-[0.8125rem]"
          aria-live="polite"
        >
          {lookup !== null ? (
            <>
              Held by{" "}
              {lookup.owners.map((owner, index) => (
                <span key={owner}>
                  {index > 0 ? ", " : null}
                  <span className="text-foreground font-mono">{owner}</span>
                  {index === 0 ? " (primary)" : null}
                </span>
              ))}
              . This is where the key belongs, whether or not it exists.
            </>
          ) : (
            "Each track is a node, in the order of the table. Type a key to see which nodes hold it."
          )}
        </p>
      </div>
    </Panel>
  );
}

function RingCenter({
  model,
  focus,
  lookup,
  virtualNodes,
}: {
  model: RingModel;
  focus: string | null;
  lookup: KeyLookup | null;
  virtualNodes: number | undefined;
}) {
  const share = focus !== null ? model.share.get(focus) : undefined;

  if (focus !== null && share !== undefined) {
    return (
      <>
        <p className="max-w-full truncate font-mono font-medium">{focus}</p>
        <p className="text-muted-foreground text-xs">
          primary for {formatPercent(share.primary)}
        </p>
        <p className="text-muted-foreground text-xs">
          holds {formatPercent(share.held)}
        </p>
      </>
    );
  }

  if (lookup !== null) {
    return (
      <>
        <p className="text-muted-foreground text-xs">primary</p>
        <p className="max-w-full truncate font-mono font-medium">
          {lookup.owners[0]}
        </p>
        <p className="text-muted-foreground text-xs">
          {lookup.owners.length > 1
            ? `and ${lookup.owners.length - 1} ${lookup.owners.length === 2 ? "replica" : "replicas"}`
            : "no replica"}
        </p>
      </>
    );
  }

  return (
    <>
      <p className="text-3xl leading-none font-semibold">
        {model.nodes.length}
      </p>
      <p className="text-muted-foreground mt-1 text-xs">
        {model.nodes.length === 1 ? "node" : "nodes"}
      </p>
      {virtualNodes !== undefined ? (
        <p className="text-muted-foreground text-xs">
          {formatCount(virtualNodes)} vnodes
        </p>
      ) : null}
    </>
  );
}

function NodeTable({
  members,
  model,
  focus,
  pinned,
  onHover,
  onPin,
}: {
  members: Member[] | undefined;
  model: RingModel | null;
  focus: string | null;
  pinned: string | null;
  onHover: (id: string | null) => void;
  onPin: (id: string | null) => void;
}) {
  return (
    <Panel className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-collapse">
        <caption className="px-4 pt-4 pb-2 text-left text-base font-semibold">
          Nodes
        </caption>
        <thead>
          <tr className="text-muted-foreground border-b text-left text-[0.8125rem]">
            <th className="py-2 pr-3 pl-4 font-normal">Node</th>
            <th className="px-3 py-2 font-normal">State</th>
            <th className="px-3 py-2 font-normal">Address</th>
            <th className="w-[28%] px-3 py-2 font-normal">
              Share of the hash space
            </th>
            <th
              className="py-2 pr-4 pl-3 text-right font-normal"
              title="Rises each time the node rejoins or refutes a suspicion"
            >
              Incarnation
            </th>
          </tr>
        </thead>
        <tbody>
          {members === undefined ? (
            <tr>
              <td
                colSpan={5}
                className="text-muted-foreground px-4 py-6"
              >
                Reading the member list
              </td>
            </tr>
          ) : (
            members.map((member) => {
              const share = model?.share.get(member.id);
              return (
                <tr
                  key={member.id}
                  data-node={member.id}
                  onPointerEnter={() => onHover(share ? member.id : null)}
                  onPointerLeave={() => onHover(null)}
                  className={cn(
                    "border-b last:border-b-0",
                    focus === member.id && "bg-muted",
                  )}
                >
                  <td className="py-2.5 pr-3 pl-4">
                    {share ? (
                      <button
                        type="button"
                        aria-pressed={pinned === member.id}
                        title="Keep this node highlighted on the ring"
                        onClick={() =>
                          onPin(pinned === member.id ? null : member.id)
                        }
                        className="rounded-sm font-mono font-medium underline-offset-4 hover:underline aria-pressed:underline"
                      >
                        {member.id}
                      </button>
                    ) : (
                      <span className="font-mono font-medium">{member.id}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <MemberStateLabel state={member.state} />
                  </td>
                  <td className="text-muted-foreground px-3 py-2.5 font-mono text-[0.8125rem]">
                    {member.address}
                  </td>
                  <td className="px-3 py-2.5">
                    {share ? (
                      <ShareBar
                        primary={share.primary}
                        held={share.held}
                      />
                    ) : (
                      <span className="text-muted-foreground">
                        Not on the ring
                      </span>
                    )}
                  </td>
                  <td className="tabular py-2.5 pr-4 pl-3 text-right">
                    {formatCount(member.incarnation)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </Panel>
  );
}

/**
 * The part of the hash space a node holds, in the ring's two tones: solid
 * for what it is primary for, tinted for its replicas.
 */
function ShareBar({ primary, held }: { primary: number; held: number }) {
  return (
    <div className="flex items-center gap-3">
      <div
        aria-hidden
        className="bg-muted flex h-1.5 min-w-16 flex-1 gap-0.5 overflow-hidden rounded-full"
      >
        <span
          className="bg-data rounded-full"
          style={{ width: `${primary * 100}%` }}
        />
        <span
          className="bg-data-soft rounded-full"
          style={{ width: `${(held - primary) * 100}%` }}
        />
      </div>
      <span className="tabular text-[0.8125rem] whitespace-nowrap">
        {formatPercent(primary)}
        <span className="text-muted-foreground">
          {" "}
          primary, {formatPercent(held)} held
        </span>
      </span>
    </div>
  );
}

function Settings({
  copies,
  nodes,
  virtualNodes,
}: {
  copies: number | undefined;
  nodes: number | undefined;
  virtualNodes: number | undefined;
}) {
  const { id: clusterId } = useCluster();
  const config = useConfig(clusterId);
  const keys = useKeyCount(clusterId);

  const perNode =
    keys.data && copies && nodes ? (keys.data.total * copies) / nodes : null;
  const capacity = config.data?.capacity;

  return (
    <div className="space-y-3">
      {keys.data && keys.data.partialNodes.length > 0 ? (
        <Notice level="warning">
          {keys.data.partialNodes.join(", ")} did not answer the key count, so
          the number of keys below may be too low.
        </Notice>
      ) : null}
      <Facts className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
        <Fact label="Keys">
          {keys.data ? (
            <Link
              href="/keys"
              className="underline-offset-4 hover:underline"
            >
              {formatCount(keys.data.total)}
            </Link>
          ) : keys.isError ? (
            "Unavailable"
          ) : (
            "…"
          )}
        </Fact>
        <Fact label="Copies of each key">{copies ?? "…"}</Fact>
        <Fact label="Quorum">
          {copies ? `${quorumOf(copies)} of ${copies} copies` : "…"}
        </Fact>
        <Fact label="Virtual nodes per node">{virtualNodes ?? "…"}</Fact>
        {config.data ? (
          <>
            <Fact label="Capacity per node">
              {capacity === 0
                ? "No limit"
                : `${formatCount(config.data.capacity)} items`}
            </Fact>
            {perNode !== null && capacity ? (
              <Fact label="Estimated fill per node">
                {formatPercent(perNode / capacity)}
                <span className="text-muted-foreground font-normal">
                  {" "}
                  (about {formatCount(perNode)} items)
                </span>
              </Fact>
            ) : null}
            <Fact label="Eviction policy">
              {config.data.evictionAlgorithm.toUpperCase()}
            </Fact>
            <Fact label="Expiry sweep">
              every {formatGoDuration(config.data.expirationInterval)}
            </Fact>
          </>
        ) : null}
      </Facts>
    </div>
  );
}

function Activity() {
  const { id: clusterId } = useCluster();
  const history = useMetricHistory(clusterId);

  const chart = (
    names: Array<[metric: string, label: string]>,
  ): ChartSeries[] =>
    names.map(([metric, label], index) => ({
      id: metric,
      label,
      color: SERIES_COLORS[index]!,
      points: history.series(metric).rates,
    }));

  return (
    <Section
      id="activity"
      title="Activity"
      aside={
        <>
          Rates on the node this monitor talks to.{" "}
          <Link
            href="/metrics"
            className="text-foreground underline underline-offset-4"
          >
            All metrics
          </Link>
        </>
      }
    >
      <Panel className="grid grid-cols-1 gap-x-8 gap-y-6 p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-4">
        <TimeChart
          title="Writes coordinated"
          series={chart([["WriteAttempts", "Writes"]])}
        />
        <TimeChart
          title="Requests forwarded"
          series={chart([
            ["ForwardGet", "Reads"],
            ["ForwardSet", "Writes"],
            ["ForwardRemove", "Deletes"],
          ])}
        />
        <TimeChart
          title="Replica copies sent"
          series={chart([
            ["ReplicaFanoutSet", "Writes"],
            ["ReplicaFanoutRemove", "Deletes"],
          ])}
        />
        <TimeChart
          title="Failure signals"
          series={chart([
            ["HeartbeatFailure", "Heartbeats missed"],
            ["WriteQuorumFailures", "Quorum failures"],
            ["HintedQueued", "Hints queued"],
          ])}
        />
      </Panel>
    </Section>
  );
}
