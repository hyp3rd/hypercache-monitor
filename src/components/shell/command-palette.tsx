"use client";

import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { signOut } from "@/lib/auth/client";
import { useCluster } from "@/lib/cluster/context";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import type { Route } from "next";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { ACCESS_ITEM, NAV_ITEMS } from "./nav";
import { useClusterSwitch } from "./use-cluster-switch";

/**
 * Jump to a screen, open a key, switch cluster or theme, from anywhere,
 * with Cmd+K or Ctrl+K.
 */
export function CommandPalette({
  clusters,
}: {
  clusters: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const router = useRouter();
  const active = useCluster();
  const { setTheme } = useTheme();
  const { switchTo } = useClusterSwitch();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function run(action: () => void) {
    setOpen(false);
    setText("");
    action();
  }

  const typed = text.trim();
  const others = clusters.filter((c) => c.id !== active.id);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-muted-foreground gap-2 px-2 font-normal lg:w-56 lg:justify-start"
        aria-keyshortcuts="Meta+K Control+K"
      >
        <Search aria-hidden />
        {/* Named by its text, which narrow screens keep for screen readers. */}
        <span className="max-lg:sr-only">Go to a screen or key</span>
        <kbd className="bg-muted ml-auto rounded px-1.5 font-sans text-xs max-lg:hidden">
          ⌘K
        </kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Go to"
        description="Jump to a screen, open a key, or switch cluster."
        showCloseButton={false}
      >
        <CommandInput
          value={text}
          onValueChange={setText}
          placeholder="Type a screen name or a key"
        />
        <CommandList>
          {/* With text typed there is always something to do with it. */}
          {typed === "" ? <CommandEmpty>Nothing matches.</CommandEmpty> : null}

          {typed !== "" ? (
            // forceMount: these depend on what was typed, not on matching it.
            <CommandGroup
              heading="Keys"
              forceMount
            >
              <CommandItem
                forceMount
                value={`open-key ${typed}`}
                onSelect={() =>
                  run(() =>
                    router.push(
                      `/keys?key=${encodeURIComponent(typed)}` as Route,
                    ),
                  )
                }
              >
                Open key <span className="font-mono">{typed}</span>
              </CommandItem>
              <CommandItem
                forceMount
                value={`list-keys ${typed}`}
                onSelect={() =>
                  run(() =>
                    router.push(
                      `/keys?q=${encodeURIComponent(typed)}` as Route,
                    ),
                  )
                }
              >
                List keys matching <span className="font-mono">{typed}</span>
              </CommandItem>
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Screens">
            {[...NAV_ITEMS, ACCESS_ITEM].map((item) => (
              <CommandItem
                key={item.href}
                value={`${item.label} ${item.keywords}`}
                onSelect={() => run(() => router.push(item.href))}
              >
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>

          {others.length > 0 ? (
            <CommandGroup heading="Switch cluster">
              {others.map((cluster) => (
                <CommandItem
                  key={cluster.id}
                  value={`cluster ${cluster.name} ${cluster.id}`}
                  onSelect={() => run(() => void switchTo(cluster))}
                >
                  {cluster.name}
                  <span className="text-muted-foreground font-mono text-xs">
                    {cluster.id}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Appearance">
            <CommandItem
              value="theme light"
              onSelect={() => run(() => setTheme("light"))}
            >
              Light theme
            </CommandItem>
            <CommandItem
              value="theme dark"
              onSelect={() => run(() => setTheme("dark"))}
            >
              Dark theme
            </CommandItem>
            <CommandItem
              value="theme system"
              onSelect={() => run(() => setTheme("system"))}
            >
              Follow the system theme
            </CommandItem>
          </CommandGroup>

          <CommandGroup heading="Session">
            <CommandItem
              value="sign out log out"
              onSelect={() =>
                run(() => {
                  void signOut().then(() => {
                    router.replace("/login");
                    router.refresh();
                  });
                })
              }
            >
              Sign out
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
