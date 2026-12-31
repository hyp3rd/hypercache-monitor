import { serverEnv } from "@/env/server";
import NextAuth, { type NextAuthConfig } from "next-auth";
import "server-only";

// auth.js with one generic OIDC provider, so any identity provider that
// publishes `/.well-known/openid-configuration` works. auth.js runs the
// sign-in exchange and keeps the provider's tokens; binding the signed-in
// user to a cluster happens afterwards, in the oidc-callback route.
//
// Without AUTH_OIDC_ISSUER none of this is constructed, and callers check
// `isOIDCEnabled` first.

export const isOIDCEnabled = serverEnv.AUTH_OIDC_ISSUER !== undefined;

/**
 * The auth.js configuration. Separate from the `NextAuth()` call so that
 * tests can inspect it without running auth.js.
 */
export function makeAuthConfig(): NextAuthConfig {
  // The env schema already rejects a partial OIDC configuration, but the
  // types do not carry that, so narrow again here.
  const issuer = serverEnv.AUTH_OIDC_ISSUER;
  const clientId = serverEnv.AUTH_OIDC_CLIENT_ID;
  const clientSecret = serverEnv.AUTH_OIDC_CLIENT_SECRET;
  if (
    issuer === undefined ||
    clientId === undefined ||
    clientSecret === undefined
  ) {
    throw new Error(
      "auth.js called with missing OIDC config; should be unreachable post-zod-refine",
    );
  }

  return {
    secret: serverEnv.AUTH_SECRET,
    providers: [
      {
        id: "oidc",
        name: serverEnv.AUTH_OIDC_PROVIDER_NAME,
        type: "oidc",
        issuer,
        clientId,
        clientSecret,
        authorization: { params: { scope: serverEnv.AUTH_OIDC_SCOPES } },
        wellKnown: `${issuer}/.well-known/openid-configuration`,
      },
    ],
    session: { strategy: "jwt" },
    // Behind a reverse proxy auth.js must build its callback URLs from
    // the forwarded host, or the provider rejects them as a redirect_uri
    // mismatch. It also refuses its own sign-in POST from a host it does
    // not trust. This assumes the app is reached only through a proxy
    // that sets the host, or on localhost.
    trustHost: true,
    callbacks: {
      // Runs whenever a session is read. Right after sign-in `account` is
      // set and the provider's tokens are copied onto the JWT. Later, a
      // token that is still valid passes through and one about to expire
      // is refreshed. A failed refresh marks the JWT with
      // RefreshAccessTokenError, which `activeSession` treats as signed
      // out.
      async jwt({ token, account }) {
        if (account) {
          const expiresAt = computeExpiresAt(
            account.expires_at,
            account.expires_in,
          );
          return {
            ...token,
            accessToken: account.access_token,
            refreshToken: account.refresh_token,
            // Kept for sign-out: the provider's end_session_endpoint
            // takes it as `id_token_hint`.
            idToken: account.id_token,
            expiresAt,
            // A new sign-in clears an earlier refresh failure.
            error: undefined,
          };
        }

        const expiresAt =
          typeof token.expiresAt === "number" &&
          Number.isFinite(token.expiresAt)
            ? token.expiresAt
            : undefined;

        // Without a known expiry the token is used until the cache
        // rejects it. Refreshing blindly would spend a refresh token on
        // every read, and with rotation that ends in "invalid refresh
        // token".
        if (expiresAt === undefined) {
          return token;
        }

        // Refresh 30 seconds early, to allow for clock drift and for a
        // token that would expire while a request is on its way.
        if (Date.now() / 1000 < expiresAt - 30) {
          return token;
        }

        const refreshToken =
          typeof token.refreshToken === "string" ? token.refreshToken : "";
        if (refreshToken === "") {
          // Nothing to refresh with: the user has to sign in again.
          return { ...token, error: "RefreshAccessTokenError" as const };
        }

        try {
          return await dedupedRefresh(token, refreshToken);
        } catch (err) {
          console.error("[auth] token refresh failed:", err);
          return { ...token, error: "RefreshAccessTokenError" as const };
        }
      },
      // Puts the tokens and a refresh failure on the session object,
      // where the oidc-callback route, `activeSession` and sign-out read
      // them.
      session({ session, token }) {
        const augmented = session as typeof session & {
          accessToken?: string;
          idToken?: string;
          error?: string;
        };
        augmented.accessToken =
          typeof token.accessToken === "string" ? token.accessToken : undefined;
        augmented.idToken =
          typeof token.idToken === "string" ? token.idToken : undefined;
        augmented.error =
          typeof token.error === "string" ? token.error : undefined;
        return augmented;
      },
    },
  };
}

/**
 * When the access token expires, in seconds since the epoch, from
 * whichever of the two fields the provider sent. Undefined when it sent
 * neither, or something that is not a number.
 */
function computeExpiresAt(
  expiresAt: number | null | undefined,
  expiresIn: number | null | undefined,
): number | undefined {
  if (typeof expiresAt === "number" && Number.isFinite(expiresAt)) {
    return expiresAt;
  }
  if (typeof expiresIn === "number" && Number.isFinite(expiresIn)) {
    return Math.floor(Date.now() / 1000) + expiresIn;
  }
  return undefined;
}

interface DiscoveryDoc {
  tokenEndpoint: string;
  endSessionEndpoint: string | undefined;
}

let discoveryCache: Promise<DiscoveryDoc> | undefined;

async function discoverEndpoints(issuer: string): Promise<DiscoveryDoc> {
  discoveryCache ??= (async () => {
    const response = await fetch(`${issuer}/.well-known/openid-configuration`, {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(
        `OIDC discovery failed: HTTP ${response.status} from ${issuer}`,
      );
    }
    const doc = (await response.json()) as {
      token_endpoint?: string;
      end_session_endpoint?: string;
    };
    if (typeof doc.token_endpoint !== "string") {
      throw new Error(
        `OIDC discovery doc at ${issuer} is missing token_endpoint`,
      );
    }
    return {
      tokenEndpoint: doc.token_endpoint,
      // Optional in the discovery document. Without it, signing out ends
      // the session here but not at the provider.
      endSessionEndpoint:
        typeof doc.end_session_endpoint === "string"
          ? doc.end_session_endpoint
          : undefined,
    };
  })();
  return discoveryCache;
}

/**
 * Refreshes in flight, by the refresh token they were started with. Two
 * session reads at the same moment would otherwise both present the same
 * refresh token; a provider that rotates tokens accepts the first and
 * answers the second with invalid_grant. The second caller waits for the
 * first one's result instead.
 */
const inflightRefreshes = new Map<string, Promise<Record<string, unknown>>>();

/**
 * How long the result of a refresh is kept, by the refresh token that was
 * spent on it. A request that still carries the old token just after
 * another request rotated it gets the result from the cache, where the
 * provider would reject it. Thirty seconds covers that overlap without
 * hiding for long a token that was really revoked.
 */
const rotationCacheTTLMs = 30_000;

interface RotationEntry {
  result: Record<string, unknown>;
  expiresAtMs: number;
}

const recentRotations = new Map<string, RotationEntry>();

function cacheRotation(
  oldRefreshToken: string,
  result: Record<string, unknown>,
): void {
  recentRotations.set(oldRefreshToken, {
    result,
    expiresAtMs: Date.now() + rotationCacheTTLMs,
  });
}

/** The cached result for a refresh token, unless it has expired. */
function readRotationCache(
  oldRefreshToken: string,
): Record<string, unknown> | undefined {
  const entry = recentRotations.get(oldRefreshToken);
  if (entry === undefined) {
    return undefined;
  }
  if (Date.now() > entry.expiresAtMs) {
    recentRotations.delete(oldRefreshToken);
    return undefined;
  }
  return entry.result;
}

/**
 * Refreshes at most once per refresh token: a recent result is reused, a
 * refresh in flight is joined, and only otherwise is the provider called.
 * A failure is not cached, so the next read tries again.
 */
async function dedupedRefresh(
  token: Record<string, unknown>,
  refreshToken: string,
): Promise<Record<string, unknown>> {
  const cached = readRotationCache(refreshToken);
  if (cached !== undefined) {
    return cached;
  }

  const existing = inflightRefreshes.get(refreshToken);
  if (existing !== undefined) {
    return existing;
  }

  const promise = refreshAccessToken(token, refreshToken)
    .then((result) => {
      cacheRotation(refreshToken, result);
      return result;
    })
    .finally(() => {
      inflightRefreshes.delete(refreshToken);
    });

  inflightRefreshes.set(refreshToken, promise);
  return promise;
}

/** Empties both caches. For tests. */
export function resetRefreshCachesForTests(): void {
  inflightRefreshes.clear();
  recentRotations.clear();
}

/**
 * Exchanges a refresh token for a new access token at the provider's
 * token endpoint, which is read from its discovery document. auth.js has
 * no refresh of its own. A provider may rotate the refresh token with
 * each use or keep it: a new one in the answer replaces the old.
 */
async function refreshAccessToken(
  token: Record<string, unknown>,
  refreshToken: string,
): Promise<Record<string, unknown>> {
  const issuer = serverEnv.AUTH_OIDC_ISSUER;
  const clientId = serverEnv.AUTH_OIDC_CLIENT_ID;
  const clientSecret = serverEnv.AUTH_OIDC_CLIENT_SECRET;
  if (
    issuer === undefined ||
    clientId === undefined ||
    clientSecret === undefined
  ) {
    throw new Error(
      "refresh called with missing OIDC config; should be unreachable",
    );
  }

  const { tokenEndpoint } = await discoverEndpoints(issuer);
  const tokenUrl = tokenEndpoint;
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  });

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: params,
    cache: "no-store",
  });

  const refreshed = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || refreshed.access_token === undefined) {
    throw new Error(
      `refresh_token grant failed: HTTP ${response.status} ${refreshed.error ?? ""} ${refreshed.error_description ?? ""}`.trim(),
    );
  }

  return {
    ...token,
    accessToken: refreshed.access_token,
    expiresAt:
      typeof refreshed.expires_in === "number"
        ? Math.floor(Date.now() / 1000) + refreshed.expires_in
        : token.expiresAt,
    // A rotating provider sends a new refresh token; others keep the old.
    refreshToken: refreshed.refresh_token ?? refreshToken,
    error: undefined,
  };
}

/**
 * Ends the session at the identity provider through its
 * end_session_endpoint (OpenID Connect RP-Initiated Logout). auth.js's
 * own `signOut()` only clears its cookie, and the provider would sign the
 * user straight back in.
 *
 * Returns false when there is nothing to call (OIDC off, no such endpoint
 * advertised) or the provider refused. Network and discovery errors are
 * thrown; the caller treats all of it as best effort.
 */
export async function rpInitiatedLogout(idToken: string): Promise<boolean> {
  if (!isOIDCEnabled) return false;
  const issuer = serverEnv.AUTH_OIDC_ISSUER;
  if (issuer === undefined) return false;

  const { endSessionEndpoint } = await discoverEndpoints(issuer);
  if (endSessionEndpoint === undefined) return false;

  const url = new URL(endSessionEndpoint);
  url.searchParams.set("id_token_hint", idToken);

  const response = await fetch(url, {
    method: "GET",
    redirect: "manual",
    cache: "no-store",
  });

  // A redirect is the usual answer to a successful logout. It is not
  // followed: the session ending at the provider is all that is wanted.
  return (
    response.status < 400 || response.status === 302 || response.status === 303
  );
}

/**
 * Stands in for the auth.js functions when OIDC is off. Callers check
 * `isOIDCEnabled` first; one that does not gets an error, not an empty
 * session.
 */
function authNoOp(): never {
  throw new Error(
    "auth.js called but OIDC is disabled (AUTH_OIDC_ISSUER unset); " +
      "guard call sites with `isOIDCEnabled`",
  );
}

const constructed = isOIDCEnabled ? NextAuth(makeAuthConfig()) : null;

// With OIDC off, each of these throws.
export const handlers = constructed?.handlers ?? {
  GET: authNoOp,
  POST: authNoOp,
};

export const auth = constructed?.auth ?? authNoOp;
export const signIn = constructed?.signIn ?? authNoOp;
export const signOut = constructed?.signOut ?? authNoOp;
