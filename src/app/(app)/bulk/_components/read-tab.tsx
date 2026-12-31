"use client";

import { DataTable, type DataTableColumn } from "@/components/data-table";
import { EmptyState, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { batchGet, type BatchGetResult } from "@/lib/api/bulk";
import { toExportRows } from "@/lib/bulk/rows";
import { serializeCsv } from "@/lib/csv/csv";
import { downloadFile } from "@/lib/download";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";
import { decodeBase64, decodeUtf8 } from "@/lib/value-decode";
import { useState } from "react";
import { Download } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { KeysField } from "./keys-field";
import { Outcome } from "./outcome";
import { RunStatus } from "./run-status";
import { useBatchRun } from "./use-batch-run";

const send = async (clusterId: string, keys: string[]) =>
  (await batchGet(clusterId, keys)).results;

function bytesOf(result: BatchGetResult): Uint8Array | null {
  if (result.value === undefined) return null;
  try {
    return decodeBase64(result.value);
  } catch {
    return null;
  }
}

const columns: DataTableColumn<BatchGetResult>[] = [
  {
    accessorKey: "key",
    header: "Key",
    cell: ({ row }) => (
      <Link
        href={`/keys?key=${encodeURIComponent(row.original.key)}` as Route}
        className="font-mono text-[0.8125rem] break-all underline-offset-4 hover:underline"
      >
        {row.original.key}
      </Link>
    ),
  },
  {
    accessorKey: "found",
    header: "Result",
    cell: ({ row }) =>
      row.original.found ? (
        <Outcome level="good">Found</Outcome>
      ) : (
        <Outcome level="neutral">Missing</Outcome>
      ),
  },
  {
    id: "size",
    header: "Size",
    accessorFn: (result) => bytesOf(result)?.length ?? -1,
    cell: ({ row }) => {
      const bytes = bytesOf(row.original);
      return bytes ? (
        <span className="tabular whitespace-nowrap">
          {formatBytes(bytes.length)}
        </span>
      ) : null;
    },
  },
  {
    accessorKey: "ttl_ms",
    header: "Expires",
    cell: ({ row }) =>
      !row.original.found ? null : row.original.ttl_ms === undefined ? (
        <span className="text-muted-foreground">Never</span>
      ) : (
        <span className="whitespace-nowrap">
          in {formatDuration(row.original.ttl_ms)}
        </span>
      ),
  },
  {
    id: "value",
    header: "Value",
    enableSorting: false,
    cell: ({ row }) => {
      const bytes = bytesOf(row.original);
      if (bytes === null) return null;
      const text = decodeUtf8(bytes);
      return text === null ? (
        <span className="text-muted-foreground">Binary</span>
      ) : (
        <span className="line-clamp-2 font-mono text-[0.8125rem] break-all">
          {text.slice(0, 160)}
        </span>
      );
    },
  },
];

export function ReadTab() {
  const [keys, setKeys] = useState<string[]>([]);
  const run = useBatchRun(keys, send, { changesData: false });
  const found = run.results.filter((r) => r.found).length;

  function download() {
    downloadFile(
      "keys.csv",
      serializeCsv(toExportRows(run.results)),
      "text/csv",
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <Panel className="grid gap-4 p-4 sm:p-5">
        <KeysField
          label="Keys to read"
          onChange={setKeys}
        />
        <div className="flex gap-2">
          <Button
            onClick={run.start}
            disabled={run.running || keys.length === 0}
          >
            {run.running
              ? "Reading"
              : `Read ${formatCount(keys.length)} ${keys.length === 1 ? "key" : "keys"}`}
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
          <EmptyState title={run.running ? "Reading" : "No results yet"}>
            {run.running
              ? "Results appear as each request returns."
              : "Each key is listed with whether it exists, its size, its expiry and the start of its value."}
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-5">
              <p
                className="tabular"
                aria-live="polite"
              >
                <span className="font-medium">{formatCount(found)} found</span>
                <span className="text-muted-foreground">
                  , {formatCount(run.results.length - found)} missing
                </span>
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={download}
              >
                <Download aria-hidden />
                Download as CSV
              </Button>
            </div>
            <DataTable
              caption="Keys read"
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
