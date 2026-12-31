import type { Scope } from "@/lib/auth/session";
import { activeSession } from "@/lib/auth/session";
import { getCluster } from "@/lib/clusters/registry";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import "server-only";

export interface ProxyOptions {
  /** Which of the cluster's two listeners receives the request. */
  target: "api" | "mgmt";
  /**
   * The cluster the browser addressed, from the route. It must be the
   * session's active cluster.
   */
  clusterId: string;
  /**
   * The upstream path, one decoded segment per entry. Each entry is sent
   * as exactly one path segment, so a cache key may hold `/`, `?`, `#`
   * or `%`.
   */
  segments: readonly string[];
  requiredScope?: Scope;
  /**
   * How long the cache may take to start answering. Defaults to eight
   * seconds for a read and thirty for a write.
   */
  timeoutMs?: number;
}

const READ_TIMEOUT_MS = 8_000;
const WRITE_TIMEOUT_MS = 30_000;

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Hop-by-hop headers, plus the two that belong to this server and must
// never reach the cache: the session cookie and the inbound Host.
const DROPPED_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "cookie",
  "host",
]);

/**
 * Forwards a browser request to the active cluster with the session's
 * bearer token. The browser never holds the token; this is the only place
 * it is attached.
 */
export async function proxyToCache(
  req: NextRequest,
  opts: ProxyOptions,
): Promise<Response> {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();

  const auth = await activeSession();
  if (!auth) {
    return jsonError(
      401,
      "UNAUTHORIZED",
      "no active cluster session",
      requestId,
    );
  }

  // The session has one active cluster, and another tab may have changed
  // it since this page was rendered. Serving the request anyway would
  // read from, or write to, a cluster other than the one the page shows.
  if (opts.clusterId !== auth.clusterId) {
    return jsonError(
      409,
      "CLUSTER_MISMATCH",
      `this page shows cluster ${opts.clusterId}, but the session has moved to ${auth.clusterId}`,
      requestId,
    );
  }

  if (opts.requiredScope && !auth.session.scopes.includes(opts.requiredScope)) {
    return jsonError(
      403,
      "FORBIDDEN",
      `requires scope: ${opts.requiredScope}`,
      requestId,
    );
  }

  if (MUTATING_METHODS.has(req.method)) {
    const refusal = crossOriginRefusal(req);
    if (refusal !== null) return jsonError(403, "CSRF", refusal, requestId);
  }

  const path = upstreamPath(opts.segments);
  if (path === null) {
    return jsonError(400, "BAD_REQUEST", "invalid request path", requestId);
  }

  const cluster = getCluster(auth.clusterId);
  if (!cluster) {
    return jsonError(
      500,
      "CLUSTER_GONE",
      "active cluster not in registry",
      requestId,
    );
  }

  const upstreamUrl = new URL(
    path,
    opts.target === "api" ? cluster.apiBaseUrl : cluster.mgmtBaseUrl,
  );
  for (const [name, value] of req.nextUrl.searchParams.entries()) {
    upstreamUrl.searchParams.set(name, value);
  }

  const headers = new Headers();
  for (const [name, value] of req.headers.entries()) {
    if (!DROPPED_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  }
  headers.set("authorization", `Bearer ${auth.session.token}`);
  headers.set("x-request-id", requestId);

  const body =
    req.method === "GET" || req.method === "HEAD"
      ? undefined
      : await req.arrayBuffer();

  // A node that accepted the connection and then hangs would otherwise
  // keep the request, and the screen waiting on it, open forever. The
  // limit covers the time until the answer starts; a stream that is
  // already flowing, such as the event stream, is not cut off. When the
  // browser gives up, the request to the cache is dropped with it.
  const timeoutMs =
    opts.timeoutMs ??
    (MUTATING_METHODS.has(req.method) ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS);
  const abort = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort.abort();
  }, timeoutMs);
  req.signal.addEventListener("abort", () => abort.abort(), { once: true });

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method: req.method,
      headers,
      body,
      // The cache never redirects; following one would hide a wrong URL.
      redirect: "manual",
      cache: "no-store",
      signal: abort.signal,
    });
  } catch (err) {
    if (timedOut) {
      return jsonError(
        504,
        "UPSTREAM_TIMEOUT",
        `the cache did not answer within ${timeoutMs / 1000} seconds`,
        requestId,
      );
    }
    return jsonError(
      502,
      "UPSTREAM_FAILURE",
      `upstream fetch failed: ${(err as Error).message}`,
      requestId,
    );
  } finally {
    clearTimeout(timer);
  }

  const responseHeaders = new Headers();
  for (const [name, value] of upstream.headers.entries()) {
    if (!DROPPED_HEADERS.has(name.toLowerCase())) {
      responseHeaders.set(name, value);
    }
  }
  if (!responseHeaders.has("x-request-id")) {
    responseHeaders.set("x-request-id", requestId);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

/**
 * Builds the upstream path from decoded segments, or returns null when a
 * segment is empty or a dot segment: URL resolution would fold those into
 * a different route than the one the caller named.
 */
export function upstreamPath(segments: readonly string[]): string | null {
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === "..") return null;
  }
  return "/" + segments.map(encodeURIComponent).join("/");
}

/**
 * Says why a mutating request is refused as cross-origin, or null when it
 * is same-origin. Sec-Fetch-Site is set by the browser and cannot be
 * forged from script, so it decides when present. Without it, the Origin
 * host must equal the Host header; `req.nextUrl.origin` is no use here,
 * because `next dev` derives it from its configured hostname rather than
 * from the request.
 */
function crossOriginRefusal(req: NextRequest): string | null {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite !== null) {
    return fetchSite === "same-origin"
      ? null
      : `cross-origin request rejected (sec-fetch-site=${fetchSite})`;
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin === null || host === null) return "missing origin/host headers";

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return "malformed origin header";
  }
  return originHost === host ? null : "origin/host mismatch";
}

function jsonError(
  status: number,
  code: string,
  message: string,
  requestId: string,
): Response {
  return NextResponse.json(
    { error: message, code },
    { status, headers: { "x-request-id": requestId } },
  );
}
