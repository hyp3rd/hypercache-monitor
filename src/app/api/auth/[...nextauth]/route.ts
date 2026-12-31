import { handlers, isOIDCEnabled } from "@/lib/auth/oidc";
import { type NextRequest, NextResponse } from "next/server";

// Where auth.js handles its own paths under /api/auth (sign-in, callback,
// CSRF token). The routes in the folders next to this one take precedence
// over the catch-all. Without OIDC every path here answers 404.

export async function GET(req: NextRequest): Promise<Response> {
  if (!isOIDCEnabled) {
    return NextResponse.json(
      { error: "OIDC not configured", code: "NOT_FOUND" },
      { status: 404 },
    );
  }
  return handlers.GET(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!isOIDCEnabled) {
    return NextResponse.json(
      { error: "OIDC not configured", code: "NOT_FOUND" },
      { status: 404 },
    );
  }
  return handlers.POST(req);
}
