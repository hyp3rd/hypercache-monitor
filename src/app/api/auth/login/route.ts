import { getSession, type Scope } from "@/lib/auth/session";
import { DEFAULT_CLUSTER_ID, getCluster } from "@/lib/clusters/registry";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

// Sign in with a bearer token. The token is tried against the cluster's
// `GET /v1/me`, which needs the read scope: an answer proves that the
// cluster is reachable and the token valid, and carries the identity and
// the scopes the cache grants it. Those go into the session cookie, and
// the proxy checks scopes against them.

const bodySchema = z.object({
  token: z.string().min(1).max(4096),
  // The cluster to sign in to; the default one when absent.
  clusterId: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, "clusterId must match [a-zA-Z0-9_-]+")
    .optional(),
});

// The fields of `/v1/me` this route uses. Unknown fields pass, so that a
// newer cache does not break sign-in.
const meResponseSchema = z
  .object({
    id: z.string().min(1).max(256),
    scopes: z.array(z.enum(["read", "write", "admin"])).max(8),
  })
  .passthrough();

export async function POST(req: NextRequest): Promise<Response> {
  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "missing or invalid token in request body",
        code: "BAD_REQUEST",
      },
      { status: 400 },
    );
  }

  const clusterId = parsed.data.clusterId ?? DEFAULT_CLUSTER_ID;
  const cluster = getCluster(clusterId);
  if (!cluster) {
    return NextResponse.json(
      { error: `unknown cluster: ${clusterId}`, code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const meUrl = new URL("/v1/me", cluster.apiBaseUrl);
  let probe: Response;
  try {
    probe = await fetch(meUrl, {
      method: "GET",
      headers: { authorization: `Bearer ${parsed.data.token}` },
      cache: "no-store",
      // A node that hangs must not leave the sign-in form waiting.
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
      { error: "invalid token", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }
  if (probe.status === 403) {
    return NextResponse.json(
      { error: "token has no read scope", code: "FORBIDDEN" },
      { status: 403 },
    );
  }
  if (probe.status === 404) {
    // The cache answers but has no /v1/me: it is older than this monitor
    // supports.
    return NextResponse.json(
      {
        error:
          "cluster does not expose GET /v1/me; cache server too old for this monitor",
        code: "UPSTREAM_FAILURE",
      },
      { status: 502 },
    );
  }
  if (!probe.ok) {
    return NextResponse.json(
      {
        error: `auth probe failed: HTTP ${probe.status}`,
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
        error: `auth probe returned non-JSON body: ${(err as Error).message}`,
        code: "UPSTREAM_FAILURE",
      },
      { status: 502 },
    );
  }

  const meParsed = meResponseSchema.safeParse(payload);
  if (!meParsed.success) {
    return NextResponse.json(
      { error: "auth probe returned malformed body", code: "UPSTREAM_FAILURE" },
      { status: 502 },
    );
  }

  const identity = meParsed.data.id;
  const scopes: Scope[] = meParsed.data.scopes;

  const session = await getSession();
  session.activeClusterId = clusterId;
  session.sessions = {
    ...(session.sessions ?? {}),
    [clusterId]: { token: parsed.data.token, identity, scopes },
  };
  await session.save();

  return NextResponse.json({ ok: true, clusterId, identity, scopes });
}
