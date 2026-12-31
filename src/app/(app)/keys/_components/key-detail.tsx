"use client";

import { CopyButton } from "@/components/copy-button";
import { EmptyState, ErrorNote, Fact, Facts } from "@/components/page";
import { Button } from "@/components/ui/button";
import { fetchKey, type ItemEnvelope } from "@/lib/api/keys";
import { useCluster } from "@/lib/cluster/context";
import { formatDateTime, formatDuration } from "@/lib/format";
import { queryKeys } from "@/lib/query/keys";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { ArrowLeft, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { DeleteKey } from "./delete-key";
import { KeyEditor } from "./key-editor";
import { ValueView } from "./value-view";

export function KeyDetail({
  keyName,
  canWrite,
  onClose,
}: {
  keyName: string | null;
  canWrite: boolean;
  onClose: () => void;
}) {
  const { id: clusterId } = useCluster();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);

  const query = useQuery({
    queryKey: queryKeys.key(clusterId, keyName ?? ""),
    queryFn: ({ signal }) => fetchKey(clusterId, keyName!, { signal }),
    enabled: keyName !== null,
  });

  if (keyName === null) {
    return (
      <EmptyState
        title="Select a key"
        className="h-full justify-center"
      >
        Its value, expiry and owners show up here. Press / to filter the list.
      </EmptyState>
    );
  }

  const item = query.data;

  return (
    <article
      aria-label={`Key ${keyName}`}
      className="p-4 sm:p-5"
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={onClose}
        className="mb-3 -ml-2 lg:hidden"
      >
        <ArrowLeft aria-hidden />
        All keys
      </Button>

      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-1">
          <h2 className="font-mono text-base font-medium break-all">
            {keyName}
          </h2>
          <CopyButton
            text={keyName}
            label="Copy key"
          />
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Read the key again"
            title="Read the key again"
            onClick={() => void query.refetch()}
          >
            <RefreshCw
              aria-hidden
              className={cn(query.isFetching && "animate-spin")}
            />
          </Button>
          {canWrite && item ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDialog("edit")}
              >
                <Pencil aria-hidden />
                Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDialog("delete")}
              >
                <Trash2 aria-hidden />
                Delete
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <div className="mt-5">
        {query.isError ? (
          <ErrorNote
            title="The key could not be read"
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : query.isPending ? (
          <p className="text-muted-foreground">Reading the key</p>
        ) : item === null || item === undefined ? (
          <EmptyState
            title="No key with this name"
            className="rounded-lg border sm:items-start sm:text-left"
            action={
              canWrite ? (
                <Button onClick={() => setDialog("edit")}>Create it</Button>
              ) : null
            }
          >
            It may have expired, been evicted or deleted, or never existed.
          </EmptyState>
        ) : (
          <Item
            item={item}
            readAt={query.dataUpdatedAt}
          />
        )}
      </div>

      {dialog === "edit" ? (
        <KeyEditor
          mode={item ? "edit" : "create"}
          keyName={keyName}
          item={item ?? undefined}
          onClose={() => setDialog(null)}
          onStored={() => setDialog(null)}
        />
      ) : null}
      {dialog === "delete" ? (
        <DeleteKey
          keyName={keyName}
          onClose={() => setDialog(null)}
          onDeleted={() => {
            setDialog(null);
            onClose();
          }}
        />
      ) : null}
    </article>
  );
}

function Item({ item, readAt }: { item: ItemEnvelope; readAt: number }) {
  return (
    <div className="space-y-6">
      <Facts className="grid-cols-2 xl:grid-cols-4">
        <Fact label="Expires">
          <Expiry
            ttlMs={item.ttl_ms}
            readAt={readAt}
          />
        </Fact>
        <Fact label="Version">
          <span className="font-mono">{item.version}</span>
        </Fact>
        <Fact label="Written through">
          <span className="font-mono">{item.origin ?? "Unknown"}</span>
        </Fact>
        <Fact label="Last updated">
          {item.last_updated
            ? formatDateTime(new Date(item.last_updated))
            : "Unknown"}
        </Fact>
      </Facts>

      <section aria-labelledby="owners-title">
        <h3
          id="owners-title"
          className="text-muted-foreground mb-1.5 text-[0.8125rem]"
        >
          Held by
        </h3>
        <ol className="flex flex-wrap gap-x-5 gap-y-1">
          {item.owners.map((owner, index) => (
            <li key={owner}>
              <span className="font-mono font-medium">{owner}</span>
              {index === 0 ? (
                <span className="text-muted-foreground"> primary</span>
              ) : null}
            </li>
          ))}
        </ol>
        {!item.owners.includes(item.node) ? (
          <p className="text-muted-foreground mt-1 text-[0.8125rem]">
            Read through <span className="font-mono">{item.node}</span>, which
            asked an owner for it.
          </p>
        ) : null}
      </section>

      <ValueView
        keyName={item.key}
        base64={item.value}
      />
    </div>
  );
}

/**
 * Counts down from the time to live the cache reported when the key was
 * read. Both ends of that sum are this browser's clock, so a clock that
 * differs from the cache's does not shift the result.
 */
function Expiry({
  ttlMs,
  readAt,
}: {
  ttlMs: number | undefined;
  readAt: number;
}) {
  const now = useNow();
  if (ttlMs === undefined) return "Never";

  const at = readAt + ttlMs;
  return (
    <span title={formatDateTime(at)}>
      {at > now ? `in ${formatDuration(at - now)}` : "Expired"}
    </span>
  );
}
