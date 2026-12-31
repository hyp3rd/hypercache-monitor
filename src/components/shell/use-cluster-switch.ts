"use client";

import { switchCluster } from "@/lib/auth/client";
import { asSentence } from "@/lib/format";
import { useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/**
 * Switches the session to another cluster. Without a session for it yet,
 * the user is sent to sign in with that cluster preselected.
 */
export function useClusterSwitch() {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function switchTo(cluster: { id: string; name: string }) {
    if (pendingId !== null) return;
    setPendingId(cluster.id);
    const result = await switchCluster(cluster.id);
    setPendingId(null);

    if (result.ok) {
      router.refresh();
    } else if (result.needsLogin) {
      router.push(`/login?cluster=${encodeURIComponent(cluster.id)}` as Route);
    } else {
      toast.error(`Could not switch to ${cluster.name}`, {
        description: asSentence(result.message),
      });
    }
  }

  return { switchTo, pendingId };
}
