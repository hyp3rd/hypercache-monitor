"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCluster } from "@/lib/cluster/context";
import { Check, ChevronsUpDown, Loader2 } from "lucide-react";
import { useClusterSwitch } from "./use-cluster-switch";

export function ClusterPicker({
  clusters,
}: {
  clusters: { id: string; name: string }[];
}) {
  const active = useCluster();
  const { switchTo, pendingId } = useClusterSwitch();

  if (clusters.length < 2) {
    return (
      <span
        className="text-muted-foreground max-w-[7.5rem] truncate px-1 sm:max-w-[14rem]"
        title="Cluster"
      >
        {active.name}
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="max-w-[7.5rem] gap-1.5 px-2 font-normal sm:max-w-[14rem]"
          aria-label={`Cluster: ${active.name}. Switch cluster`}
        >
          <span className="truncate">{active.name}</span>
          <ChevronsUpDown
            aria-hidden
            className="text-muted-foreground size-3.5"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-64"
      >
        <DropdownMenuLabel className="text-muted-foreground font-normal">
          Clusters
        </DropdownMenuLabel>
        {clusters.map((cluster) => {
          const isActive = cluster.id === active.id;
          return (
            <DropdownMenuItem
              key={cluster.id}
              disabled={pendingId !== null}
              onSelect={(event) => {
                if (isActive) return;
                // Keep the menu open so the spinner is seen.
                event.preventDefault();
                void switchTo(cluster);
              }}
              className="gap-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{cluster.name}</span>
                <span className="text-muted-foreground block truncate font-mono text-xs">
                  {cluster.id}
                </span>
              </span>
              {pendingId === cluster.id ? (
                <Loader2
                  aria-hidden
                  className="animate-spin"
                />
              ) : isActive ? (
                <Check aria-label="Current cluster" />
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
