"use client";

import { clusterMembersSchema, mgmtPath } from "@/lib/api/mgmt";
import { queryKeys } from "@/lib/query/keys";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

export interface TopologyEvents {
  /** Whether the event stream is open right now. */
  connected: boolean;
  /** When the last frame arrived. */
  lastEventAt: Date | null;
}

interface Options {
  enabled?: boolean;
  /** Replaces the browser's EventSource in tests. */
  eventSourceFactory?: (url: string) => EventSource;
}

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;

/**
 * Follows the cache's `/cluster/events` stream and writes each member list
 * it sends into the query cache, so every screen that reads the members
 * updates the moment a node changes state. The stream is closed while the
 * tab is hidden and reopened with a growing delay after an error.
 */
export function useTopologyEvents(
  clusterId: string,
  options: Options = {},
): TopologyEvents {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState<Date | null>(null);
  const enabled = options.enabled !== false;

  // Read through a ref so that a new factory identity on every render does
  // not reopen the stream.
  const factoryRef = useRef(options.eventSourceFactory);
  useEffect(() => {
    factoryRef.current = options.eventSourceFactory;
  });

  useEffect(() => {
    if (!enabled) return;

    const url = mgmtPath(clusterId, "cluster/events");
    let stopped = false;
    let attempt = 0;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const close = () => {
      setConnected(false);
      source?.close();
      source = null;
    };

    const open = () => {
      if (stopped) return;
      source = (factoryRef.current ?? ((u) => new EventSource(u)))(url);

      source.addEventListener("open", () => {
        attempt = 0;
        setConnected(true);
      });

      source.addEventListener("members", (event) => {
        const members = parseFrame(event);
        if (members === null) return;
        queryClient.setQueryData(queryKeys.members(clusterId), members);
        setLastEventAt(new Date());
      });

      source.addEventListener("heartbeat", () => {
        setLastEventAt(new Date());
      });

      source.addEventListener("error", () => {
        close();
        if (stopped) return;
        const delay =
          RECONNECT_DELAYS_MS[
            Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)
          ]!;
        attempt += 1;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          open();
        }, delay);
      });
    };

    const onVisibility = () => {
      if (document.hidden) {
        close();
        if (reconnectTimer !== null) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
      } else if (source === null && reconnectTimer === null) {
        attempt = 0;
        open();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    if (!document.hidden) open();

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      close();
    };
  }, [clusterId, enabled, queryClient]);

  return { connected, lastEventAt };
}

function parseFrame(event: MessageEvent) {
  let raw: unknown;
  try {
    raw = JSON.parse(event.data);
  } catch (err) {
    console.warn("[cluster events] members frame is not JSON:", err);
    return null;
  }
  const parsed = clusterMembersSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn("[cluster events] unexpected members frame:", parsed.error);
    return null;
  }
  return parsed.data;
}
