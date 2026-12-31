import { sessionOptions, type SessionData } from "@/lib/auth/session";
import { baseFromHost } from "@/lib/url/host-base";
import { getIronSession } from "iron-session";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/**
 * Sends a visitor without a session to the sign-in page before any screen
 * renders. This is Next's request proxy (the former middleware); the
 * forwarder to the cache is `src/lib/api/proxy.ts`.
 */
export async function proxy(req: NextRequest) {
  const res = NextResponse.next();
  const session = await getIronSession<SessionData>(req, res, sessionOptions);
  if (!session.activeClusterId) {
    // Built by hand for the host (see baseFromHost), so the path prefix
    // has to be added by hand as well.
    return NextResponse.redirect(
      new URL(`${req.nextUrl.basePath}/login`, baseFromHost(req)),
    );
  }
  return res;
}

// Every screen is behind the session. The sign-in page, this app's API
// routes (which check the session themselves) and static files are not.
export const config = {
  matcher: ["/((?!login|api/|_next/static|_next/image|favicon\\.ico).*)"],
};
