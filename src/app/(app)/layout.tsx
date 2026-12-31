import { AppShell } from "@/components/shell/app-shell";
import { activeSession } from "@/lib/auth/session";
import { listClusters } from "@/lib/clusters/registry";
import { toListItem } from "@/lib/clusters/types";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const auth = await activeSession();
  if (!auth) redirect("/login");

  const clusters = listClusters().map(toListItem);
  const name =
    clusters.find((c) => c.id === auth.clusterId)?.name ?? auth.clusterId;

  return (
    <AppShell
      cluster={{ id: auth.clusterId, name, scopes: auth.session.scopes }}
      clusters={clusters}
      identity={auth.session.identity}
    >
      {children}
    </AppShell>
  );
}
