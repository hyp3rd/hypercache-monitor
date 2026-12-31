"use client";

import { SERIES_COLORS, TimeChart } from "@/components/charts/time-chart";
import {
  EmptyState,
  ErrorNote,
  Fact,
  Facts,
  Notice,
  Page,
  PageHeader,
  Panel,
  Section,
} from "@/components/page";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useCluster } from "@/lib/cluster/context";
import {
  SAMPLE_INTERVAL_MS,
  useDistMetrics,
  useMetricHistory,
  useStats,
} from "@/lib/cluster/queries";
import { formatClock, formatPercent } from "@/lib/format";
import {
  METRIC_GROUPS,
  metricSpec,
  metricsInGroup,
} from "@/lib/metrics/catalog";
import { ratio } from "@/lib/metrics/derive";
import type { HistorySnapshot } from "@/lib/metrics/history";
import { useId, useState } from "react";
import { MetricTables, type MetricGroup, type MetricRow } from "./metric-table";
import { StatsTable } from "./stats-table";

// The rates worth watching, as small charts on one shared layout. At most
// four lines to a chart.
const CHARTS: ReadonlyArray<{
  title: string;
  series: ReadonlyArray<readonly [metric: string, label: string]>;
}> = [
  {
    title: "Requests forwarded",
    series: [
      ["ForwardGet", "Reads"],
      ["ForwardSet", "Writes"],
      ["ForwardRemove", "Deletes"],
    ],
  },
  {
    title: "Writes",
    series: [
      ["WriteAttempts", "Coordinated"],
      ["ReplicaFanoutSet", "Replica copies sent"],
      ["WriteQuorumFailures", "Quorum failures"],
    ],
  },
  {
    title: "Repair",
    series: [
      ["ReadRepair", "Read repairs"],
      ["MerkleKeysPulled", "Keys pulled by anti-entropy"],
    ],
  },
  {
    title: "Hinted handoff",
    series: [
      ["HintedQueued", "Queued"],
      ["HintedReplayed", "Delivered"],
      ["HintedExpired", "Expired"],
      ["HintedDropped", "Refused"],
    ],
  },
  {
    title: "Heartbeats",
    series: [
      ["HeartbeatSuccess", "Answered"],
      ["HeartbeatFailure", "Missed"],
    ],
  },
  {
    title: "Rebalancing",
    series: [
      ["RebalancedKeys", "Keys moved"],
      ["RebalanceBatches", "Batches"],
    ],
  },
  {
    title: "Eviction",
    series: [
      ["Evictions", "By this node"],
      ["EvictionsFromPeers", "Followed from peers"],
    ],
  },
];

export function MetricsScreen() {
  const { id: clusterId } = useCluster();
  const metrics = useDistMetrics(clusterId);
  const stats = useStats(clusterId);
  const history = useMetricHistory(clusterId);

  return (
    <Page>
      <PageHeader title="Metrics">
        What one node counts: the one this monitor talks to. Sampled every{" "}
        {SAMPLE_INTERVAL_MS / 1000} seconds; rates cover up to the last 15
        minutes.
      </PageHeader>

      <div className="space-y-8">
        {metrics.isError ? (
          <ErrorNote
            title={
              metrics.data === undefined
                ? "The metrics could not be read"
                : "The metrics stopped updating"
            }
            error={metrics.error}
            onRetry={() => void metrics.refetch()}
          />
        ) : null}

        {metrics.data?.lastAutoSyncError ? (
          <Notice level="warning">
            <p className="font-medium">The last anti-entropy tick failed</p>
            <p className="text-muted-foreground break-words">
              {metrics.data.lastAutoSyncError}
            </p>
          </Notice>
        ) : null}

        <Section
          id="rates"
          title="Rates per second"
          aside={
            history.at !== null
              ? `Last sample ${formatClock(history.at)}`
              : undefined
          }
        >
          <Panel className="p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-x-8 gap-y-7 md:grid-cols-2 xl:grid-cols-4">
              {CHARTS.map((chart) => (
                <TimeChart
                  key={chart.title}
                  title={chart.title}
                  height={148}
                  series={chart.series.map(([metric, label], index) => ({
                    id: metric,
                    label,
                    color: SERIES_COLORS[index]!,
                    points: history.series(metric).rates,
                  }))}
                />
              ))}
              <Ratios history={history} />
            </div>
          </Panel>
        </Section>

        <Counters
          history={history}
          missing={metrics.data?.missing ?? []}
          reported={Object.keys(metrics.data?.values ?? {})}
        />

        <Section
          id="background"
          title="Background work"
          aside="Recorded by the cache when its eviction and expiry loops run"
        >
          <Panel className="px-4 py-2 sm:px-5">
            {stats.isError ? (
              <ErrorNote
                title="The statistics could not be read"
                error={stats.error}
                className="my-2 border-0 px-0"
              />
            ) : stats.data === undefined ? (
              <p className="text-muted-foreground py-3">Reading</p>
            ) : Object.keys(stats.data).length === 0 ? (
              <p className="text-muted-foreground py-3">
                Nothing recorded yet. The first entries appear after the first
                loop has run.
              </p>
            ) : (
              <StatsTable stats={stats.data} />
            )}
          </Panel>
        </Section>
      </div>
    </Page>
  );
}

/** Figures worked out from two counters each, over the node's uptime. */
function Ratios({ history }: { history: HistorySnapshot }) {
  const value = (name: string) => history.series(name).value;
  const writes = value("WriteAttempts");
  const copies = ratio(value("WriteAcks"), writes);
  const missedQuorum = ratio(value("WriteQuorumFailures"), writes);
  const missedBeats = ratio(
    value("HeartbeatFailure"),
    value("HeartbeatSuccess") + value("HeartbeatFailure"),
  );

  return (
    <div>
      <p className="mb-2 font-medium">Since the node started</p>
      <Facts>
        <Fact label="Copies confirmed per write">
          {copies === null ? "No writes yet" : copies.toFixed(2)}
        </Fact>
        <Fact label="Writes that missed quorum">
          {missedQuorum === null
            ? "No writes yet"
            : formatPercent(missedQuorum, 2)}
        </Fact>
        <Fact label="Heartbeats missed">
          {missedBeats === null
            ? "None sent yet"
            : formatPercent(missedBeats, 2)}
        </Fact>
      </Facts>
    </div>
  );
}

function Counters({
  history,
  missing,
  reported,
}: {
  history: HistorySnapshot;
  missing: readonly string[];
  reported: readonly string[];
}) {
  const id = useId();
  const [filter, setFilter] = useState("");
  const [showZero, setShowZero] = useState(false);

  const needle = filter.trim().toLowerCase();
  const isMissing = new Set(missing);
  let hidden = 0;

  // A row stays when it matches the filter; without a filter, when it has
  // a value or zeros were asked for. A metric the cache does not report is
  // always worth a row.
  const keep = (row: MetricRow, groupLabel: string): boolean => {
    if (needle !== "") {
      return `${row.label} ${row.name} ${row.help ?? ""} ${groupLabel}`
        .toLowerCase()
        .includes(needle);
    }
    if (showZero || row.missing || history.series(row.name).value !== 0) {
      return true;
    }
    hidden++;
    return false;
  };

  const unknown: MetricRow[] = reported
    .filter((name) => metricSpec(name) === undefined)
    .sort()
    .map((name) => ({
      name,
      label: name,
      kind: "counter",
      help: "Reported by the cache; this monitor has no description for it.",
    }));

  const groups: MetricGroup[] = [
    ...METRIC_GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      rows: metricsInGroup(group.id).map((spec): MetricRow => ({
        ...spec,
        missing: isMissing.has(spec.name),
      })),
    })),
    { id: "other", label: "Other", rows: unknown },
  ]
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => keep(row, group.label)),
    }))
    .filter((group) => group.rows.length > 0);

  return (
    <Section
      id="counters"
      title="Counters"
    >
      {missing.length > 0 ? (
        <Notice
          level="neutral"
          className="mb-3"
        >
          This cache does not report {missing.length}{" "}
          {missing.length === 1 ? "metric" : "metrics"} this monitor knows; they
          are marked below. It is probably an older version.
        </Notice>
      ) : null}

      <Panel>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b p-3 sm:px-5">
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="Filter metrics"
            placeholder="Filter metrics"
            autoComplete="off"
            className="max-w-64"
          />
          <div className="flex items-center gap-2">
            <Switch
              id={`${id}-zero`}
              checked={showZero || needle !== ""}
              disabled={needle !== ""}
              onCheckedChange={setShowZero}
            />
            <Label
              htmlFor={`${id}-zero`}
              className="font-normal"
            >
              Show metrics at zero
            </Label>
          </div>
          <p
            className="text-muted-foreground ml-auto text-[0.8125rem]"
            aria-live="polite"
          >
            {history.samples === 0
              ? "Waiting for the first sample"
              : hidden > 0
                ? `${hidden} at zero not shown`
                : null}
          </p>
        </div>

        {history.samples === 0 ? null : groups.length === 0 ? (
          <EmptyState title="No metric matches">
            The filter looks at names, descriptions and group names.
          </EmptyState>
        ) : (
          <MetricTables
            groups={groups}
            history={history}
          />
        )}
      </Panel>
    </Section>
  );
}
