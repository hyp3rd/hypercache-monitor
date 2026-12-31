import { serverEnv } from "@/env/server";
import type { SessionOptions } from "iron-session";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import "server-only";

// The session is one iron-session cookie, encrypted and signed with
// IRON_SESSION_SECRET; there is no session store on the server. For each
// cluster the user has signed in to it holds a bearer token, an identity
// and scopes, and it says which of those clusters is the active one.
// Cluster URLs are not in it: the server looks them up in the registry.

export type Scope = "read" | "write" | "admin";

/**
 * Where a cluster's bearer token comes from: pasted on the sign-in form
 * ("static") or issued by the identity provider ("oidc"). A session
 * without a source is static. Only `activeSession` and sign-out care.
 */
export type SessionSource = "static" | "oidc";

export interface ClusterSession {
  token: string;
  identity: string;
  scopes: Scope[];
  source?: SessionSource;
}

export interface SessionData {
  activeClusterId?: string;
  sessions?: Record<string, ClusterSession>;
}

// Browsers drop a cookie marked Secure that arrives over plain http, and
// the user is then sent back to sign in on every request. So the flag
// follows the scheme of the public URL when AUTH_URL gives one, and
// otherwise assumes https only in production.
const cookieSecure: boolean = (() => {
  if (serverEnv.AUTH_URL !== undefined) {
    return new URL(serverEnv.AUTH_URL).protocol === "https:";
  }
  return serverEnv.NODE_ENV === "production";
})();

export const sessionOptions: SessionOptions = {
  password: serverEnv.IRON_SESSION_SECRET,
  cookieName: serverEnv.IRON_SESSION_COOKIE_NAME,
  cookieOptions: {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure,
    maxAge: 60 * 60 * 8, // 8 hours
    path: "/",
  },
};

/**
 * The session of the current request, empty when there is none. Change
 * the returned object and call `save()` to write the cookie.
 */
export async function getSession() {
  const cookieStore = await cookies();
  return getIronSession<SessionData>(cookieStore, sessionOptions);
}

/**
 * The session bound to a request and to the response that will answer it.
 * A route that answers with `NextResponse.redirect()` needs this form: a
 * cookie set through `cookies()` does not reliably reach a response the
 * route constructs itself, while `save()` here writes Set-Cookie onto
 * that response directly.
 */
export async function getSessionFor(req: NextRequest, res: NextResponse) {
  return getIronSession<SessionData>(req, res, sessionOptions);
}

/**
 * The credentials for the active cluster, or null when the user is not
 * signed in to it.
 *
 * For a session that came from the identity provider the token is read
 * from auth.js on every call: auth.js refreshes it, and the cookie here
 * does not hold it. When auth.js has no token, or its refresh failed, the
 * user counts as signed out.
 */
export async function activeSession(): Promise<{
  clusterId: string;
  session: ClusterSession;
} | null> {
  const data = await getSession();
  const id = data.activeClusterId;
  if (!id) return null;
  const stored = data.sessions?.[id];
  if (!stored) return null;

  if (stored.source === "oidc") {
    const overlay = await oidcBearerOverride();
    if (overlay === "refresh-failed") return null;
    if (overlay !== null) {
      return { clusterId: id, session: { ...stored, token: overlay } };
    }
    // auth.js has no token: its cookie expired or was cleared. An OIDC
    // session keeps no token of its own to fall back on (see the
    // oidc-callback route).
    return null;
  }

  return { clusterId: id, session: stored };
}

/**
 * Asks auth.js for the current access token: the token, null when auth.js
 * has no session or no token, or "refresh-failed" when its refresh
 * against the identity provider was rejected.
 *
 * The import is dynamic so that this module does not pull in auth.js
 * when OIDC is off.
 */
async function oidcBearerOverride(): Promise<string | null | "refresh-failed"> {
  if (serverEnv.AUTH_OIDC_ISSUER === undefined) {
    return null;
  }
  const { auth, isOIDCEnabled } = await import("./oidc");
  if (!isOIDCEnabled) return null;
  const session = (await auth()) as {
    accessToken?: string;
    error?: string;
  } | null;
  if (session?.error === "RefreshAccessTokenError") return "refresh-failed";
  if (typeof session?.accessToken === "string") return session.accessToken;
  return null;
}
