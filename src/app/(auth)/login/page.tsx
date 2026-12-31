import { BrandMark } from "@/components/brand-mark";
import { serverEnv } from "@/env/server";
import { isOIDCEnabled } from "@/lib/auth/oidc";
import { listClusters } from "@/lib/clusters/registry";
import { toListItem } from "@/lib/clusters/types";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { LoginPanel } from "./_components/login-panel";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ cluster?: string | string[] }>;
}) {
  const clusters = listClusters();
  const { cluster: requested } = await searchParams;

  // Which cluster to offer first: the one asked for in the URL, else the
  // one whose `hosts` list names the host this page was opened on, else
  // the first.
  const host = (await headers()).get("host")?.split(":")[0]?.toLowerCase();
  const initial =
    clusters.find((c) => c.id === requested) ??
    clusters.find((c) => host !== undefined && c.hosts?.includes(host)) ??
    clusters[0];

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="mb-6 flex items-center gap-2.5 text-xl font-semibold">
          <BrandMark size={28} />
          HyperCache Monitor
        </h1>
        <LoginPanel
          clusters={clusters.map(toListItem)}
          initialClusterId={initial?.id}
          oidcProvider={
            isOIDCEnabled ? serverEnv.AUTH_OIDC_PROVIDER_NAME : null
          }
        />
      </div>
    </main>
  );
}
