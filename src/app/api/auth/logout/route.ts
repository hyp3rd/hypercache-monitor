import {
  auth as oidcAuth,
  isOIDCEnabled,
  rpInitiatedLogout,
  signOut as oidcSignOut,
} from "@/lib/auth/oidc";
import { getSession, type ClusterSession } from "@/lib/auth/session";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

// Sign out. Without a query it ends every cluster's session. With
// `?cluster=<id>` it ends that one and keeps the rest; if that cluster
// was the active one, the first of the remaining clusters by ID becomes
// active.
//
// The session exists only in the sealed cookie, so signing out means
// rewriting or clearing that cookie.

const querySchema = z.object({
  cluster: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, "cluster must match [a-zA-Z0-9_-]+")
    .optional(),
});

export async function POST(req: NextRequest): Promise<Response> {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    cluster: url.searchParams.get("cluster") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid cluster id in query", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const session = await getSession();

  if (parsed.data.cluster === undefined) {
    // Signing out of everything also ends the auth.js session, if any
    // cluster was signed in to through the identity provider.
    if (anyOIDCSession(session.sessions)) {
      await signOutAuthJsBestEffort();
    }
    session.destroy();
    return NextResponse.json({ ok: true, mode: "all" });
  }

  const targetId = parsed.data.cluster;
  const sessions = { ...(session.sessions ?? {}) };

  // Signing out of a cluster that has no session succeeds: a second
  // click or a stale tab asks for a state that already holds.
  if (!(targetId in sessions)) {
    return NextResponse.json({
      ok: true,
      mode: "cluster",
      clusterId: targetId,
      removed: false,
    });
  }

  // Note where the session came from before removing it. The auth.js
  // session ends with the last cluster that was signed in to through it.
  const droppedSession = sessions[targetId];
  const droppedWasOIDC = droppedSession?.source === "oidc";

  delete sessions[targetId];
  session.sessions = sessions;

  if (droppedWasOIDC && !anyOIDCSession(sessions)) {
    await signOutAuthJsBestEffort();
  }

  // With no cluster left the cookie is destroyed: a session naming an
  // active cluster it has no credentials for would fail every request.
  if (session.activeClusterId === targetId) {
    const remaining = Object.keys(sessions).sort();
    const next = remaining[0];

    if (next === undefined) {
      session.destroy();
      return NextResponse.json({
        ok: true,
        mode: "cluster",
        clusterId: targetId,
        removed: true,
        sessionDestroyed: true,
      });
    }

    session.activeClusterId = next;
  }

  await session.save();

  return NextResponse.json({
    ok: true,
    mode: "cluster",
    clusterId: targetId,
    removed: true,
    activeClusterId: session.activeClusterId,
  });
}

/** Whether any cluster's session came from the identity provider. */
function anyOIDCSession(
  sessions: Record<string, ClusterSession> | undefined,
): boolean {
  return (
    sessions !== undefined &&
    Object.values(sessions).some((s) => s.source === "oidc")
  );
}

/**
 * Ends the identity provider's session and then the auth.js one. The
 * first is what makes the next sign-in ask for credentials again;
 * without it the provider signs the user straight back in.
 *
 * Neither failure may stop the sign-out here. The provider may be
 * unreachable or not support logout, and another tab may already have
 * cleared the auth.js cookie.
 */
async function signOutAuthJsBestEffort(): Promise<void> {
  if (!isOIDCEnabled) {
    return;
  }

  // The provider first: this needs the ID token from the auth.js session,
  // which the local sign-out below removes.
  try {
    const session = (await oidcAuth()) as { idToken?: string } | null;
    const idToken = session?.idToken;
    if (typeof idToken === "string" && idToken.length > 0) {
      const ok = await rpInitiatedLogout(idToken);
      if (!ok) {
        console.warn(
          "[logout] RP-initiated logout returned non-2xx; IdP session may persist",
        );
      }
    }
  } catch (err) {
    console.warn("[logout] RP-initiated logout failed (best-effort):", err);
  }

  // `redirect: false` keeps auth.js from answering with a redirect of
  // its own.
  try {
    await oidcSignOut({ redirect: false });
  } catch (err) {
    console.warn("[logout] auth.js signOut failed (best-effort):", err);
  }
}
