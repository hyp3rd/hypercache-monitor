"use client";

import { Page, PageHeader, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useCluster } from "@/lib/cluster/context";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Plus } from "lucide-react";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyDetail } from "./key-detail";
import { KeyEditor } from "./key-editor";
import { KeyList } from "./key-list";

/**
 * Keys on the left, the selected key on the right. The filter (`q`) and
 * the selection (`key`) live in the URL, so a view can be linked to.
 */
export function KeysScreen() {
  const { scopes } = useCluster();
  const router = useRouter();
  const params = useSearchParams();
  const pattern = params.get("q") ?? "";
  // `k` is what links to a key were written with before.
  const selected = params.get("key") ?? params.get("k");
  const canWrite = scopes.includes("write");

  const [creating, setCreating] = useState(false);

  function navigate(next: { q?: string; key?: string | null }) {
    const search = new URLSearchParams();
    const q = next.q ?? pattern;
    const key = next.key === undefined ? selected : next.key;
    if (q !== "") search.set("q", q);
    if (key) search.set("key", key);
    const query = search.toString();
    router.replace((query === "" ? "/keys" : `/keys?${query}`) as Route, {
      scroll: false,
    });
  }

  return (
    <Page className="flex flex-col lg:h-[calc(100dvh-var(--shell-height))] lg:pb-6">
      <PageHeader
        title="Keys"
        actions={
          canWrite ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              New key
            </Button>
          ) : null
        }
      />

      <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <div
          className={cn(
            "flex min-h-0 flex-col lg:w-[24rem] lg:shrink-0 lg:border-r",
            selected && "max-lg:hidden",
          )}
        >
          <KeyList
            pattern={pattern}
            selected={selected}
            onPattern={(q) => navigate({ q })}
            onSelect={(key) => navigate({ key })}
          />
        </div>
        <div
          className={cn(
            "min-h-0 min-w-0 flex-1 lg:overflow-y-auto",
            !selected && "max-lg:hidden",
          )}
        >
          <KeyDetail
            // Remount per key, so nothing of the last key's view carries over.
            key={selected ?? ""}
            keyName={selected}
            canWrite={canWrite}
            onClose={() => navigate({ key: null })}
          />
        </div>
      </Panel>

      {creating ? (
        <KeyEditor
          mode="create"
          onClose={() => setCreating(false)}
          onStored={(key) => {
            setCreating(false);
            navigate({ key });
          }}
        />
      ) : null}
    </Page>
  );
}
