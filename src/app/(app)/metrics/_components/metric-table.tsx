import { Sparkline } from "@/components/charts/sparkline";
import { StatusIcon } from "@/components/status";
import {
  formatBytes,
  formatCount,
  formatNanos,
  formatRate,
} from "@/lib/format";
import type { MetricKind } from "@/lib/metrics/catalog";
import { recentlyActive } from "@/lib/metrics/derive";
import type { HistorySnapshot } from "@/lib/metrics/history";

export interface MetricRow {
  name: string;
  label: string;
  kind: MetricKind;
  help?: string;
  trouble?: boolean;
  /** The cache did not send this metric. */
  missing?: boolean;
}

export interface MetricGroup {
  id: string;
  label: string;
  rows: readonly MetricRow[];
}

function formatValue(kind: MetricKind, value: number): string {
  if (kind === "duration") return formatNanos(value);
  if (kind === "bytes") return formatBytes(value);
  return formatCount(value);
}

/**
 * One table per group, set in two columns where there is room. A row says
 * what the metric is, its value, and for a counter how fast it is growing
 * and the shape of the last minutes.
 */
export function MetricTables({
  groups,
  history,
}: {
  groups: readonly MetricGroup[];
  history: HistorySnapshot;
}) {
  return (
    <div className="gap-x-10 px-4 pt-1 pb-2 sm:px-5 xl:columns-2">
      {groups.map((group) => (
        <table
          key={group.id}
          data-group={group.id}
          className="mb-5 w-full break-inside-avoid border-collapse"
        >
          <thead>
            <tr className="border-b text-left">
              <th className="pt-3 pr-3 pb-2 font-semibold">{group.label}</th>
              <th className="text-muted-foreground px-3 pt-3 pb-2 text-right text-[0.8125rem] font-normal">
                Value
              </th>
              <th className="text-muted-foreground px-3 pt-3 pb-2 text-right text-[0.8125rem] font-normal">
                Rate
              </th>
              <th className="text-muted-foreground pt-3 pb-2 pl-3 text-[0.8125rem] font-normal max-sm:hidden">
                Last minutes
              </th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map((row) => (
              <Row
                key={row.name}
                row={row}
                history={history}
              />
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

function Row({ row, history }: { row: MetricRow; history: HistorySnapshot }) {
  const series = history.series(row.name);
  const counter = row.kind === "counter" && !row.missing;
  const rising = row.trouble === true && recentlyActive(series.rates);

  return (
    <tr
      data-metric={row.name}
      className="border-b align-top last:border-b-0"
    >
      <th
        scope="row"
        className="py-2 pr-3 text-left font-normal"
      >
        <span className="flex items-center gap-1.5 font-medium">
          {rising ? (
            <>
              <StatusIcon
                level="warning"
                size={14}
              />
              <span className="sr-only">Rising: </span>
            </>
          ) : null}
          {row.label}
        </span>
        {row.help ? (
          <span className="text-muted-foreground block text-[0.8125rem]">
            {row.help}
          </span>
        ) : null}
      </th>
      <td className="tabular px-3 py-2 text-right whitespace-nowrap">
        {row.missing ? (
          <span className="text-muted-foreground">Not reported</span>
        ) : (
          formatValue(row.kind, series.value)
        )}
      </td>
      <td className="tabular text-muted-foreground px-3 py-2 text-right whitespace-nowrap">
        {counter ? formatRate(series.rate) : null}
      </td>
      <td className="w-24 py-2 pl-3 max-sm:hidden">
        {counter ? <Sparkline points={series.rates} /> : null}
      </td>
    </tr>
  );
}
