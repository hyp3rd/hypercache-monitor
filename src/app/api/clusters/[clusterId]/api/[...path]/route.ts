import { proxyToCache } from "@/lib/api/proxy";
import type { NextRequest } from "next/server";

interface RouteContext {
  params: Promise<{ clusterId: string; path: string[] }>;
}

async function handle(req: NextRequest, ctx: RouteContext): Promise<Response> {
  const { clusterId, path } = await ctx.params;
  return proxyToCache(req, { target: "api", clusterId, segments: path });
}

export {
  handle as DELETE,
  handle as GET,
  handle as HEAD,
  handle as PATCH,
  handle as POST,
  handle as PUT,
};
