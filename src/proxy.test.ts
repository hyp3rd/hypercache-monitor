import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The session module reads the environment when it is imported, even
// though iron-session itself is mocked below.
process.env.IRON_SESSION_SECRET = "x".repeat(48);
process.env.HYPERCACHE_API_URL ??= "http://cache:8080";
process.env.HYPERCACHE_MGMT_URL ??= "http://cache:8081";

// The redirect to the sign-in page must be built from the Host header.
// Under a standalone build `req.nextUrl` carries the address the server
// listens on (0.0.0.0), and a redirect there loses the session cookie.

vi.mock("iron-session", () => ({ getIronSession: vi.fn() }));

const { getIronSession } = await import("iron-session");
const { proxy } = await import("./proxy");

beforeEach(() => {
  vi.mocked(getIronSession).mockReset();
});

function makeReq(
  url: string,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(new URL(url), { headers });
}

describe("request proxy", () => {
  it("redirects unauthenticated requests to /login on the operator-visible host", async () => {
    vi.mocked(getIronSession).mockResolvedValueOnce({} as unknown as never);

    // The listen address is in the URL; the real host is in the header.
    const req = makeReq("http://0.0.0.0:3000/keys", {
      host: "monitor.example.com",
    });

    const res = await proxy(req);

    expect(res.status).toBe(307);
    const location = res.headers.get("location");
    expect(location).toBe("http://monitor.example.com/login");
  });

  it("uses X-Forwarded-Host when behind a proxy (k8s ingress / nginx)", async () => {
    vi.mocked(getIronSession).mockResolvedValueOnce({} as unknown as never);

    const req = makeReq("http://internal.k8s.svc/keys", {
      host: "internal.k8s.svc",
      "x-forwarded-host": "monitor.example.com",
      "x-forwarded-proto": "https",
    });

    const res = await proxy(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://monitor.example.com/login",
    );
  });

  it("passes through authenticated requests (NextResponse.next)", async () => {
    vi.mocked(getIronSession).mockResolvedValueOnce({
      activeClusterId: "default",
    } as unknown as never);

    const req = makeReq("http://localhost:3000/keys", {
      host: "localhost:3000",
    });

    const res = await proxy(req);

    // NextResponse.next() returns a 200; no Location header.
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });
});
