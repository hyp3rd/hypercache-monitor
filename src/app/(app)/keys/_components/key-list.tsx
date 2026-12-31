"use client";

import { EmptyState, ErrorNote, Notice } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchKeyList } from "@/lib/api/keys-list";
import { useCluster } from "@/lib/cluster/context";
import { formatCount } from "@/lib/format";
import { queryKeys } from "@/lib/query/keys";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { useInfiniteQuery } from "@tanstack/react-query";

const PAGE_SIZE = 100;
const TYPING_PAUSE_MS = 250;

export function KeyList({
  pattern,
  selected,
  onPattern,
  onSelect,
}: {
  pattern: string;
  selected: string | null;
  onPattern: (pattern: string) => void;
  onSelect: (key: string) => void;
}) {
  const { id: clusterId } = useCluster();
  const [text, setText] = useState(pattern);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // The filter lives in the URL, which is updated a moment after typing
  // stops. Each value sent there comes back as the `pattern` prop; those
  // echoes are told apart from a change made elsewhere (the back button,
  // the command palette) by remembering what was sent.
  const sent = useRef<string[]>([]);

  useEffect(() => {
    const index = sent.current.indexOf(pattern);
    if (index >= 0) {
      sent.current.splice(0, index + 1);
    } else {
      sent.current = [];
      setText(pattern);
    }
  }, [pattern]);

  function send(value: string) {
    sent.current.push(value);
    onPattern(value);
  }

  // Ask the cache once the typing pauses, not on every keystroke.
  useEffect(() => {
    if (text === pattern) return;
    const timer = setTimeout(() => {
      sent.current.push(text);
      onPattern(text);
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text, pattern, onPattern]);

  // "/" jumps to the filter from anywhere on the screen.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing =
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const query = useInfiniteQuery({
    queryKey: queryKeys.keyList(clusterId, pattern),
    queryFn: ({ pageParam, signal }) =>
      fetchKeyList(
        clusterId,
        { q: pattern, cursor: pageParam, limit: PAGE_SIZE },
        { signal },
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor || undefined,
  });

  const pages = query.data?.pages ?? [];
  const keys = pages.flatMap((page) => page.keys);
  const total = pages[0]?.totalMatched;
  const partial = [...new Set(pages.flatMap((page) => page.partialNodes))];

  function moveFocus(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [
      ...(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
    ];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (next) {
      event.preventDefault();
      next.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      inputRef.current?.focus();
    }
  }

  return (
    <>
      <div className="border-b p-3">
        <div className="relative">
          <Search
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
          />
          <Input
            ref={inputRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => {
              if (text !== pattern) send(text);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                listRef.current?.querySelector("button")?.focus();
              }
            }}
            aria-label="Filter keys"
            aria-keyshortcuts="/"
            placeholder="Prefix, or a pattern like user:*"
            autoComplete="off"
            spellCheck={false}
            className="pl-8 font-mono placeholder:font-sans placeholder:tracking-normal"
          />
        </div>
        <div className="text-muted-foreground mt-2 flex items-center justify-between gap-2 text-[0.8125rem]">
          <p aria-live="polite">
            {total === undefined
              ? query.isError
                ? "No result"
                : "Listing keys"
              : pattern === ""
                ? `${formatCount(total)} ${total === 1 ? "key" : "keys"}`
                : `${formatCount(total)} of the keys match`}
          </p>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Refresh the list"
            title="Refresh the list"
            onClick={() => void query.refetch()}
          >
            <RefreshCw
              aria-hidden
              className={cn(query.isFetching && "animate-spin")}
            />
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {partial.length > 0 ? (
          <Notice
            level="warning"
            className="m-3"
          >
            {partial.join(", ")} did not answer. Keys held only there are
            missing from this list.
          </Notice>
        ) : null}

        {query.isError ? (
          <ErrorNote
            title={
              pattern === ""
                ? "The keys could not be listed"
                : "That filter did not work"
            }
            error={query.error}
            onRetry={() => void query.refetch()}
            className="m-3"
          />
        ) : query.isPending ? (
          <p className="text-muted-foreground p-4">Listing keys</p>
        ) : keys.length === 0 ? (
          <EmptyState
            title={pattern === "" ? "The cache is empty" : "No key matches"}
          >
            {pattern === ""
              ? "Keys appear here as soon as something is stored."
              : "A filter without * or ? matches keys that start with it."}
          </EmptyState>
        ) : (
          <>
            <ul
              ref={listRef}
              aria-label="Keys"
              onKeyDown={moveFocus}
            >
              {keys.map((key) => (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => onSelect(key)}
                    aria-current={key === selected ? "true" : undefined}
                    title={key}
                    className={cn(
                      "block w-full truncate border-l-2 border-transparent px-3.5 py-1.5 text-left font-mono text-[0.8125rem] -outline-offset-2",
                      "hover:bg-muted aria-[current]:border-foreground aria-[current]:bg-muted aria-[current]:font-medium",
                    )}
                  >
                    {key}
                  </button>
                </li>
              ))}
            </ul>
            {query.hasNextPage ? (
              <div className="p-3">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  {query.isFetchingNextPage ? (
                    <Loader2
                      aria-hidden
                      className="animate-spin"
                    />
                  ) : null}
                  Show{" "}
                  {formatCount(Math.min(PAGE_SIZE, (total ?? 0) - keys.length))}{" "}
                  more
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
