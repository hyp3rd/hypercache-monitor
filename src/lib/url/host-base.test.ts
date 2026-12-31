import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { baseFromHost } from "./host-base";

// The order: X-Forwarded-Host, then Host, then the host of the request
// URL. The protocol follows X-Forwarded-Proto in the same way.

function makeReq(
  url: string,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(new URL(url), { headers });
}

describe("baseFromHost", () => {
  it("uses Host header when X-Forwarded-Host is absent", () => {
    const req = makeReq("http://0.0.0.0:3000/api/auth/oidc-callback", {
      host: "monitor.example.com",
    });
    const base = baseFromHost(req);
    expect(base.host).toBe("monitor.example.com");
    expect(base.protocol).toBe("http:");
  });

  it("prefers X-Forwarded-Host over Host (proxied deployment)", () => {
    const req = makeReq("http://0.0.0.0:3000/api/auth/oidc-callback", {
      host: "internal.k8s.svc",
      "x-forwarded-host": "monitor.example.com",
      "x-forwarded-proto": "https",
    });
    const base = baseFromHost(req);
    expect(base.host).toBe("monitor.example.com");
    expect(base.protocol).toBe("https:");
  });

  it("falls back to req.nextUrl.host when no Host headers are set", () => {
    // No real client omits Host; a request built in code can.
    const req = new NextRequest(new URL("http://standby.local:9999/x"));
    const base = baseFromHost(req);
    expect(base.host).toBe("standby.local:9999");
  });

  it("derives protocol from req.nextUrl when X-Forwarded-Proto is absent", () => {
    const req = makeReq("https://0.0.0.0:3000/x", {
      host: "monitor.example.com",
    });
    const base = baseFromHost(req);
    expect(base.protocol).toBe("https:");
  });

  it("returns a same-origin base; relative paths resolve against it", () => {
    // How callers use it: `new URL("/login", baseFromHost(req))`.
    const req = makeReq("http://0.0.0.0:3000/api/auth/oidc-callback", {
      host: "localhost:3000",
    });
    const target = new URL("/login", baseFromHost(req));
    expect(target.href).toBe("http://localhost:3000/login");
  });
});
