"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/auth/client";
import { useCluster } from "@/lib/cluster/context";
import { useTransition } from "react";
import { ChevronDown, CircleUser } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function AccountMenu({ identity }: { identity: string }) {
  const { scopes } = useCluster();
  const router = useRouter();
  const [signingOut, startSignOut] = useTransition();

  function onSignOut() {
    startSignOut(async () => {
      await signOut();
      router.replace("/login");
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="max-w-[12rem] gap-1 px-2 font-normal"
          aria-label={`Account: ${identity}`}
        >
          <CircleUser
            aria-hidden
            className="sm:hidden"
          />
          <span className="truncate font-mono max-sm:hidden">{identity}</span>
          <ChevronDown
            aria-hidden
            className="text-muted-foreground size-3.5 max-sm:hidden"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
      >
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate font-mono font-medium">
            {identity}
          </span>
          <span className="text-muted-foreground block">
            {scopes.length > 0 ? `Can ${scopes.join(", ")}` : "No scopes"}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/access">Access and scopes</Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={signingOut}
          onSelect={(event) => {
            event.preventDefault();
            onSignOut();
          }}
        >
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
