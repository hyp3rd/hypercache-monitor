"use client";

import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { ClusterProvider, type ActiveCluster } from "@/lib/cluster/context";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "./account-menu";
import { ClusterPicker } from "./cluster-picker";
import { ClusterStatus } from "./cluster-status";
import { CommandPalette } from "./command-palette";
import { LiveCluster } from "./live";
import { isActive, NAV_ITEMS } from "./nav";

export function AppShell({
  cluster,
  clusters,
  identity,
  children,
}: {
  cluster: ActiveCluster;
  clusters: { id: string; name: string }[];
  identity: string;
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    // Keyed by cluster: switching drops every screen's local state with it.
    <ClusterProvider
      key={cluster.id}
      cluster={cluster}
    >
      <LiveCluster>
        <a
          href="#main"
          className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>

        <header className="bg-card sticky top-0 z-40 border-b">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-2 px-4 sm:px-6 lg:flex-nowrap lg:px-8">
            <div className="flex h-13 min-w-0 flex-1 items-center gap-1 lg:flex-none">
              <Link
                href="/"
                className="flex items-center gap-2 rounded-md py-1 pr-2 font-semibold"
              >
                <BrandMark size={22} />
                <span className="max-sm:sr-only">HyperCache</span>
              </Link>
              <span
                aria-hidden
                className="text-line-strong"
              >
                /
              </span>
              <ClusterPicker clusters={clusters} />
            </div>

            <nav
              aria-label="Main"
              className="order-last -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto border-t px-4 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 lg:order-none lg:mx-4 lg:w-auto lg:border-t-0 lg:px-0"
            >
              {NAV_ITEMS.map((item) => {
                const current = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "relative flex h-11 shrink-0 items-center px-2.5 lg:h-13",
                      "after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full",
                      current
                        ? "after:bg-foreground font-medium"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex h-13 shrink-0 items-center gap-1 lg:ml-auto">
              <ClusterStatus />
              <CommandPalette clusters={clusters} />
              <ThemeToggle />
              <AccountMenu identity={identity} />
            </div>
          </div>
        </header>

        {children}
      </LiveCluster>
    </ClusterProvider>
  );
}
