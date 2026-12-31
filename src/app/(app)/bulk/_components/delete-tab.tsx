"use client";

import { DataTable, type DataTableColumn } from "@/components/data-table";
import { EmptyState, Panel } from "@/components/page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { batchDelete, type BatchDeleteResult } from "@/lib/api/bulk";
import { formatCount } from "@/lib/format";
import { useState } from "react";
import { KeysField } from "./keys-field";
import { Outcome } from "./outcome";
import { RunStatus } from "./run-status";
import { useBatchRun } from "./use-batch-run";

const send = async (clusterId: string, keys: string[]) =>
  (await batchDelete(clusterId, keys)).results;

const columns: DataTableColumn<BatchDeleteResult>[] = [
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
    accessorKey: "deleted",
    header: "Result",
    cell: ({ row }) =>
      row.original.deleted ? (
        <Outcome level="good">Deleted</Outcome>
      ) : (
        <Outcome level="critical">Failed</Outcome>
      ),
  },
  {
    id: "detail",
    header: "Detail",
    enableSorting: false,
    cell: ({ row }) =>
      row.original.deleted ? (
        <span className="text-muted-foreground font-mono text-[0.8125rem]">
          {row.original.owners?.join(", ")}
        </span>
      ) : (
        row.original.error
      ),
  },
];

export function DeleteTab() {
  const [keys, setKeys] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const run = useBatchRun(keys, send, { changesData: true });
  const deleted = run.results.filter((r) => r.deleted).length;
  const count = `${formatCount(keys.length)} ${keys.length === 1 ? "key" : "keys"}`;

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <Panel className="grid gap-4 p-4 sm:p-5">
        <KeysField
          label="Keys to delete"
          onChange={setKeys}
        />
        <div className="flex gap-2">
          <Button
            variant="destructive"
            onClick={() => setConfirming(true)}
            disabled={run.running || keys.length === 0}
          >
            {run.running ? "Deleting" : `Delete ${count}`}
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
          <EmptyState title={run.running ? "Deleting" : "No results yet"}>
            {run.running
              ? "Results appear as each request returns."
              : "Each key is listed with whether its deletion went through. Deleting a key that does not exist counts as deleted."}
          </EmptyState>
        ) : (
          <>
            <p
              className="tabular px-4 pt-3 sm:px-5"
              aria-live="polite"
            >
              <span className="font-medium">
                {formatCount(deleted)} deleted
              </span>
              <span className="text-muted-foreground">
                , {formatCount(run.results.length - deleted)} failed
              </span>
            </p>
            <DataTable
              caption="Keys deleted"
              columns={columns}
              data={run.results}
              filterLabel="Filter results"
            />
          </>
        )}
      </Panel>

      <AlertDialog
        open={confirming}
        onOpenChange={setConfirming}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {count}?</AlertDialogTitle>
            <AlertDialogDescription>
              They are removed from every node that holds them. This cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={run.start}
            >
              Delete {count}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
