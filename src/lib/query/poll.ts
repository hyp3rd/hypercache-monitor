"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** Whether the tab is in the foreground. True while rendering on the server. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.visibilityState === "visible",
    () => true,
  );
}

/** A refetch interval that slows down while the tab is in the background. */
export function usePollInterval(opts: {
  active: number;
  idle: number;
}): number {
  return usePageVisible() ? opts.active : opts.idle;
}
