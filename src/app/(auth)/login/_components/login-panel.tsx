"use client";

import { Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ClusterListItem } from "@/lib/clusters/types";
import { withBasePath } from "@/lib/url/base-path";
import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { OidcSignInButton } from "./oidc-sign-in-button";

/**
 * Signs in to one cluster, with single sign-on where it is set up or with
 * a cache token. The token goes to this app's server, which checks it
 * against the cluster and keeps it in an encrypted cookie.
 */
export function LoginPanel({
  clusters,
  initialClusterId,
  oidcProvider,
}: {
  clusters: ClusterListItem[];
  initialClusterId: string | undefined;
  /** The identity provider's display name, or null without single sign-on. */
  oidcProvider: string | null;
}) {
  const id = useId();
  const router = useRouter();
  const [clusterId, setClusterId] = useState(initialClusterId);
  const [token, setToken] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    startTransition(async () => {
      let response: Response;
      try {
        response = await fetch(withBasePath("/api/auth/login"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            clusterId !== undefined ? { token, clusterId } : { token },
          ),
        });
      } catch {
        setProblem("This app's server could not be reached. Try again.");
        return;
      }

      // The token has done its job either way; do not keep it in the page.
      setToken("");

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setProblem(
          body.error ?? `Sign-in failed with HTTP ${response.status}.`,
        );
        return;
      }
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <Panel className="grid gap-5 p-5">
      {clusters.length > 1 ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-cluster`}>Cluster</Label>
          <select
            id={`${id}-cluster`}
            value={clusterId}
            onChange={(event) => setClusterId(event.target.value)}
            disabled={pending}
            className="border-input bg-card h-9 rounded-md border px-2.5"
          >
            {clusters.map((cluster) => (
              <option
                key={cluster.id}
                value={cluster.id}
              >
                {cluster.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {oidcProvider !== null ? (
        <>
          <OidcSignInButton
            providerName={oidcProvider}
            clusterId={clusterId}
          />
          <p className="text-muted-foreground flex items-center gap-3 text-[0.8125rem]">
            <span className="bg-border h-px flex-1" />
            or with a token
            <span className="bg-border h-px flex-1" />
          </p>
        </>
      ) : null}

      <form
        onSubmit={onSubmit}
        className="grid gap-4"
      >
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-token`}>Cache token</Label>
          <Input
            id={`${id}-token`}
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            aria-describedby={`${id}-token-hint`}
            aria-invalid={problem !== null}
            autoComplete="off"
            autoFocus={oidcProvider === null}
            required
            disabled={pending}
            className="font-mono"
          />
          <p
            id={`${id}-token-hint`}
            className="text-muted-foreground text-[0.8125rem]"
          >
            A bearer token of this cluster. Whoever runs the cluster issues
            them.
          </p>
        </div>

        {problem !== null ? (
          <p
            role="alert"
            className="border-critical rounded-md border px-3 py-2"
          >
            {problem}
          </p>
        ) : null}

        <Button
          type="submit"
          variant={oidcProvider !== null ? "outline" : "default"}
          disabled={pending || token === ""}
        >
          {pending ? "Signing in" : "Sign in"}
        </Button>
      </form>
    </Panel>
  );
}
