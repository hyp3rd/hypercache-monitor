import type { Stat, Stats } from "@/lib/api/metrics";
import { formatCount, formatNanos } from "@/lib/format";

const KIND_LABEL: Record<Stat["kind"], string> = {
  counter: "Counter",
  gauge: "Gauge",
  timing: "Timing",
  unknown: "",
};

function format(stat: Stat, value: number): string {
  return stat.kind === "timing" ? formatNanos(value) : formatCount(value);
}

/** What the cache records about its own background work. */
export function StatsTable({ stats }: { stats: Stats }) {
  const names = Object.keys(stats).sort();
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] border-collapse">
        <caption className="sr-only">Statistics the cache records</caption>
        <thead>
          <tr className="text-muted-foreground border-b text-left text-[0.8125rem]">
            <th className="py-2 pr-3 font-normal">Name</th>
            <th className="px-3 py-2 font-normal">Kind</th>
            <th className="px-3 py-2 text-right font-normal">Latest</th>
            <th className="px-3 py-2 text-right font-normal">Mean</th>
            <th className="px-3 py-2 text-right font-normal">Lowest</th>
            <th className="px-3 py-2 text-right font-normal">Highest</th>
            <th className="py-2 pl-3 text-right font-normal">Samples</th>
          </tr>
        </thead>
        <tbody>
          {names.map((name) => {
            const stat = stats[name]!;
            return (
              <tr
                key={name}
                className="border-b last:border-b-0"
              >
                <th
                  scope="row"
                  className="py-2 pr-3 text-left font-mono text-[0.8125rem] font-medium"
                >
                  {name}
                </th>
                <td className="text-muted-foreground px-3 py-2">
                  {KIND_LABEL[stat.kind]}
                </td>
                <td className="tabular px-3 py-2 text-right whitespace-nowrap">
                  {stat.value === null ? "" : format(stat, stat.value)}
                </td>
                <td className="tabular px-3 py-2 text-right whitespace-nowrap">
                  {format(stat, stat.mean)}
                </td>
                <td className="tabular px-3 py-2 text-right whitespace-nowrap">
                  {format(stat, stat.min)}
                </td>
                <td className="tabular px-3 py-2 text-right whitespace-nowrap">
                  {format(stat, stat.max)}
                </td>
                <td className="tabular py-2 pl-3 text-right">
                  {formatCount(stat.count)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
