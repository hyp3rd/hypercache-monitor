"use client";

import { Button } from "@/components/ui/button";
import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

const subscribe = () => () => {};

export function ThemeToggle() {
  // The theme is known only in the browser. Until then an invisible button
  // of the same size holds the place, so the server's markup and the first
  // client render agree and nothing shifts.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const { resolvedTheme, setTheme } = useTheme();

  if (!hydrated) {
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-hidden
        disabled
        className="opacity-0"
      >
        <span className="size-4" />
      </Button>
    );
  }

  const dark = resolvedTheme === "dark";
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  );
}
