import { getSession } from "@/lib/auth/session";
import { getCluster } from "@/lib/clusters/registry";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

// Makes another cluster the active one, for a user who is already signed
// in to it. Answers 401 with the code NEED_LOGIN when there is no session
// for that cluster yet, so that the client can send the user to sign in.

const bodySchema = z.object({
  clusterId: z
    .string()
    .min(1)
    .max(64)
    // The ID ends up in URLs.
    .regex(/^[a-zA-Z0-9_-]+$/, "clusterId must match [a-zA-Z0-9_-]+"),
});

export async function POST(req: NextRequest): Promise<Response> {
  const json = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "missing or invalid clusterId in request body",
        code: "BAD_REQUEST",
      },
      { status: 400 },
    );
  }

  const { clusterId } = parsed.data;

  // A stale tab may name a cluster that has since been removed from the
  // registry.
  if (!getCluster(clusterId)) {
    return NextResponse.json(
      { error: `unknown cluster: ${clusterId}`, code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const session = await getSession();
  const existing = session.sessions?.[clusterId];

  // 401 and not 403: the user has not signed in to this cluster yet.
  if (!existing) {
    return NextResponse.json(
      {
        error: "no session for cluster; login required",
        code: "NEED_LOGIN",
        clusterId,
      },
      { status: 401 },
    );
  }

  session.activeClusterId = clusterId;
  await session.save();

  return NextResponse.json({ ok: true, clusterId });
}
