import { auth, isOIDCEnabled } from "@/lib/auth/oidc";
import { getSessionFor, type Scope } from "@/lib/auth/session";
import { DEFAULT_CLUSTER_ID, getCluster } from "@/lib/clusters/registry";
import { baseFromHost } from "@/lib/url/host-base";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

// Where auth.js sends the browser after a sign-in at the identity
// provider. auth.js holds the provider's tokens; this route binds the
// signed-in user to a cluster. It tries the access token against the
// cluster's `/v1/me`, as the token sign-in does, and stores the identity
// and scopes the cache reports in the session cookie.
//
// The cluster arrives in the `cluster` query parameter, which the
// sign-in form put into the callback URL.

const querySchema = z.object({
  cluster: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, "cluster must match [a-zA-Z0-9_-]+")
    .optional(),
});

const meResponseSchema = z
  .object({
    id: z.string().min(1).max(256),
    scopes: z.array(z.enum(["read", "write", "admin"])).max(8),
  })
  .passthrough();

export async function GET(req: NextRequest): Promise<Response> {
  if (!isOIDCEnabled) {
    return NextResponse.json(
      { error: "OIDC not configured", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  const base = baseFromHost(req);
  const url = new URL(req.url);
  const queryResult = querySchema.safeParse({
    cluster: url.searchParams.get("cluster") ?? undefined,
  });
  if (!queryResult.success) {
    return NextResponse.json(
      { error: "invalid cluster id", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const clusterId = queryResult.data.cluster ?? DEFAULT_CLUSTER_ID;
  const cluster = getCluster(clusterId);
  if (!cluster) {
    return NextResponse.json(
      { error: `unknown cluster: ${clusterId}`, code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  // No usable token: the route was opened without a sign-in behind it,
  // or the refresh of an old token was rejected. Either way the user
  // signs in again.
  const authSession = (await auth()) as {
    accessToken?: string;
    error?: string;
  } | null;
  if (
    !authSession?.accessToken ||
    authSession.error === "RefreshAccessTokenError"
  ) {
    console.warn(
      "[oidc-callback] auth.js session unusable; bouncing to /login",
      {
        hasAccessToken: typeof authSession?.accessToken === "string",
        error: authSession?.error,
      },
    );
    return NextResponse.redirect(
      new URL(
        `${req.nextUrl.basePath}/login?cluster=${encodeURIComponent(clusterId)}`,
        base,
      ),
    );
  }

  const accessToken = authSession.accessToken;

  const meUrl = new URL("/v1/me", cluster.apiBaseUrl);
  let probe: Response;
  try {
    probe = await fetch(meUrl, {
      method: "GET",
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `cluster unreachable: ${(err as Error).message}`,
        code: "UPSTREAM_FAILURE",
      },
      { status: 502 },
    );
  }

  if (probe.status === 401) {
    return NextResponse.json(
      { error: "OIDC token rejected by cluster", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }
  if (probe.status === 403) {
    return NextResponse.json(
      {
        error: "OIDC identity has no read scope on this cluster",
        code: "FORBIDDEN",
      },
      { status: 403 },
    );
  }
  if (!probe.ok) {
    return NextResponse.json(
      {
        error: `cluster /v1/me failed: HTTP ${probe.status}`,
        code: "UPSTREAM_FAILURE",
      },
      { status: 502 },
    );
  }

  let payload: unknown;
  try {
    payload = await probe.json();
  } catch (err) {
    return NextResponse.json(
      {
        error: `cluster returned non-JSON: ${(err as Error).message}`,
        code: "UPSTREAM_FAILURE",
      },
      { status: 502 },
    );
  }

  const meParsed = meResponseSchema.safeParse(payload);
  if (!meParsed.success) {
    return NextResponse.json(
      {
        error: "cluster returned malformed /v1/me body",
        code: "UPSTREAM_FAILURE",
      },
      { status: 502 },
    );
  }

  const identity = meParsed.data.id;
  const scopes: Scope[] = meParsed.data.scopes;

  // The session is bound to the redirect response itself. Saved through
  // `cookies()` instead, the cookie does not reach a redirect, and the
  // user lands back on the sign-in page (see `getSessionFor`).
  const redirect = NextResponse.redirect(
    new URL(`${req.nextUrl.basePath}/`, base),
  );
  const session = await getSessionFor(req, redirect);
  session.activeClusterId = clusterId;
  // The access token is not stored. It can run to a kilobyte, and sealed
  // into the cookie it can push the cookie past the 4 KiB browsers
  // accept, which drops the cookie without a trace. `activeSession` reads
  // the current token from auth.js on every request instead.
  session.sessions = {
    ...(session.sessions ?? {}),
    [clusterId]: { token: "", identity, scopes, source: "oidc" },
  };
  await session.save();
  return redirect;
}
