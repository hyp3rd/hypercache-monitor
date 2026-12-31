"use client";

import { DataTable, type DataTableColumn } from "@/components/data-table";
import { EmptyState, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  batchPut,
  type BatchPutItem,
  type BatchPutResult,
} from "@/lib/api/bulk";
import { toPutItems } from "@/lib/bulk/rows";
import { parseCsv } from "@/lib/csv/csv";
import { formatBytes, formatCount } from "@/lib/format";
import { useId, useMemo, useState } from "react";
import { Outcome } from "./outcome";
import { RunStatus } from "./run-status";
import { useBatchRun } from "./use-batch-run";

// A file larger than this is parsed without being put into the text field,
// which would make the page sluggish.
const EDITABLE_LIMIT_BYTES = 512 * 1024;

const send = async (clusterId: string, items: BatchPutItem[]) =>
  (await batchPut(clusterId, items)).results;

function parse(text: string): {
  items: BatchPutItem[];
  problem: string | null;
} {
  if (text.trim() === "") return { items: [], problem: null };
  try {
    return { items: toPutItems(parseCsv(text)), problem: null };
  } catch (err) {
    return { items: [], problem: (err as Error).message };
  }
}

const columns: DataTableColumn<BatchPutResult>[] = [
  {
    accessorKey: "key",
    header: "Key",
    cell: ({ row }) => (
      <span className="font-mono text-[0.8125rem] break-all">
        {row.original.key}
      </span>
    ),
  },
  {
    accessorKey: "stored",
    header: "Result",
    cell: ({ row }) =>
      row.original.stored ? (
        <Outcome level="good">Stored</Outcome>
      ) : (
        <Outcome level="critical">Failed</Outcome>
      ),
  },
  {
    accessorKey: "bytes",
    header: "Size",
    cell: ({ row }) =>
      row.original.bytes === undefined ? null : (
        <span className="tabular whitespace-nowrap">
          {formatBytes(row.original.bytes)}
        </span>
      ),
  },
  {
    id: "detail",
    header: "Detail",
    enableSorting: false,
    cell: ({ row }) =>
      row.original.stored ? (
        <span className="text-muted-foreground font-mono text-[0.8125rem]">
          {row.original.owners?.join(", ")}
        </span>
      ) : (
        row.original.error
      ),
  },
];

export function WriteTab() {
  const id = useId();
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);

  const { items, problem } = useMemo(
    () => parse(file?.text ?? text),
    [file, text],
  );
  const run = useBatchRun(items, send, { changesData: true });
  const stored = run.results.filter((r) => r.stored).length;

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <Panel className="grid gap-4 p-4 sm:p-5">
        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor={id}>Rows to write, as CSV</Label>
            <span
              className="text-muted-foreground tabular text-[0.8125rem]"
              aria-live="polite"
            >
              {formatCount(items.length)} {items.length === 1 ? "row" : "rows"}
            </span>
          </div>
          {file !== null ? (
            <p className="bg-muted flex items-center justify-between gap-3 rounded-md px-3 py-2">
              <span className="min-w-0 truncate font-mono">{file.name}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setFile(null)}
              >
                Remove
              </Button>
            </p>
          ) : (
            <Textarea
              id={id}
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-describedby={`${id}-hint`}
              aria-invalid={problem !== null}
              placeholder={
                "key,value,ttl_ms\nuser:0001,alice,60000\nuser:0002,bob,"
              }
              spellCheck={false}
              className="max-h-[50vh] min-h-48 font-mono"
            />
          )}
          <p
            id={`${id}-hint`}
            className="text-muted-foreground text-[0.8125rem]"
          >
            The first line names the columns: <code>key</code> and{" "}
            <code>value</code>, and if needed <code>ttl_ms</code> and{" "}
            <code>value_encoding</code> (<code>base64</code> for binary values).
            A key that exists is replaced.{" "}
            <label className="text-foreground cursor-pointer underline underline-offset-4">
              Load from a file
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  event.target.value = "";
                  if (!chosen) return;
                  void chosen.text().then((content) => {
                    if (chosen.size > EDITABLE_LIMIT_BYTES) {
                      setFile({ name: chosen.name, text: content });
                    } else {
                      setFile(null);
                      setText(content);
                    }
                  });
                }}
              />
            </label>
          </p>
          {problem !== null ? (
            <p
              role="alert"
              className="border-critical rounded-md border px-3 py-2"
            >
              {problem}
            </p>
          ) : null}
        </div>

        <div className="flex gap-2">
          <Button
            onClick={run.start}
            disabled={run.running || items.length === 0}
          >
            {run.running
              ? "Writing"
              : `Write ${formatCount(items.length)} ${items.length === 1 ? "key" : "keys"}`}
          </Button>
          {run.running ? (
            <Button
              variant="outline"
              onClick={run.stop}
            >
              Stop
            </Button>
          ) : null}
        </div>
        <RunStatus
          run={run}
          noun="keys"
        />
      </Panel>

      <Panel>
        {run.results.length === 0 ? (
          <EmptyState title={run.running ? "Writing" : "No results yet"}>
            {run.running
              ? "Results appear as each request returns."
              : "Each row is listed with whether it was stored and on which nodes."}
          </EmptyState>
        ) : (
          <>
            <p
              className="tabular px-4 pt-3 sm:px-5"
              aria-live="polite"
            >
              <span className="font-medium">{formatCount(stored)} stored</span>
              <span className="text-muted-foreground">
                , {formatCount(run.results.length - stored)} failed
              </span>
            </p>
            <DataTable
              caption="Keys written"
              columns={columns}
              data={run.results}
              filterLabel="Filter results"
            />
          </>
        )}
      </Panel>
    </div>
  );
}
