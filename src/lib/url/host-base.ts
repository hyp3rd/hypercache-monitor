import type { NextRequest } from "next/server";

/**
 * The origin the browser used to reach this app, for building redirects.
 *
 * `req.url` and `req.nextUrl` cannot be used for that. In a standalone
 * build Next derives them from the address the server listens on
 * (`0.0.0.0` in a container), and a redirect there fails or leaves the
 * browser on a host where the session cookie does not apply. The host a
 * reverse proxy forwards comes first, then the Host header.
 */
export function baseFromHost(req: NextRequest): URL {
  const host =
    req.headers.get("x-forwarded-host") ??
    req.headers.get("host") ??
    req.nextUrl.host;
  const proto =
    req.headers.get("x-forwarded-proto") ??
    req.nextUrl.protocol.replace(":", "");
  return new URL(`${proto}://${host}`);
}
