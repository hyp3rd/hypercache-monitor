"use client";

import { Button } from "@/components/ui/button";
import { signIn } from "next-auth/react";

/**
 * Starts the single sign-on redirect. On the way back, the callback route
 * turns the identity provider's session into a session for `clusterId`.
 */
export function OidcSignInButton({
  providerName,
  clusterId,
}: {
  providerName: string;
  clusterId?: string | undefined;
}) {
  const callbackUrl =
    clusterId !== undefined
      ? `/api/auth/oidc-callback?cluster=${encodeURIComponent(clusterId)}`
      : "/api/auth/oidc-callback";

  return (
    <Button
      type="button"
      onClick={() => void signIn("oidc", { callbackUrl })}
    >
      Sign in with {providerName}
    </Button>
  );
}
