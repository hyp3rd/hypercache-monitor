import { proxyToCache } from "@/lib/api/proxy";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const ALLOWED_OPS = new Set(["evict", "trigger-expiration", "clear"]);

interface RouteContext {
  params: Promise<{ clusterId: string; op: string }>;
}

// The management operations that change the cache. The admin scope is
// checked here before the request leaves, and again by the cache.
export async function POST(
  req: NextRequest,
  ctx: RouteContext,
): Promise<Response> {
  const { clusterId, op } = await ctx.params;

  if (!ALLOWED_OPS.has(op)) {
    return NextResponse.json(
      { error: `unknown control op: ${op}`, code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  return proxyToCache(req, {
    target: "mgmt",
    clusterId,
    segments: [op],
    requiredScope: "admin",
    // Clearing waits for every member to confirm.
    timeoutMs: 60_000,
  });
}
