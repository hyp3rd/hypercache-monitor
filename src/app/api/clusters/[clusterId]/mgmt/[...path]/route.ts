import { proxyToCache } from "@/lib/api/proxy";
import type { NextRequest } from "next/server";

interface RouteContext {
  params: Promise<{ clusterId: string; path: string[] }>;
}

// Read-only on purpose: the management operations that change the cache go
// through `control/[op]`, which checks the admin scope.
async function handle(req: NextRequest, ctx: RouteContext): Promise<Response> {
  const { clusterId, path } = await ctx.params;
  return proxyToCache(req, { target: "mgmt", clusterId, segments: path });
}

export { handle as GET, handle as HEAD };
