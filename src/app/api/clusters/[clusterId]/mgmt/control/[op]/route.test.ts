import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

// The admin scope is checked by the proxy before anything is sent.

vi.mock("@/lib/auth/session", () => ({ activeSession: vi.fn() }));

vi.mock("@/lib/clusters/registry", () => ({
  getCluster: vi.fn(),
  DEFAULT_CLUSTER_ID: "default",
  listClusters: vi.fn(() => []),
}));

const { activeSession } = await import("@/lib/auth/session");
const { getCluster } = await import("@/lib/clusters/registry");

const fetchMock = vi.fn();

const cluster = {
  id: "default",
  name: "Local cluster",
  apiBaseUrl: "http://cache:8080",
  mgmtBaseUrl: "http://cache:8081",
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.mocked(activeSession).mockReset();
  vi.mocked(getCluster).mockReset();
  vi.mocked(getCluster).mockReturnValue(cluster);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeReq(): NextRequest {
  // Marks the request as same-origin, which the proxy requires of a
  // request that changes data.
  return new NextRequest(
    new URL("http://localhost:3000/api/clusters/default/mgmt/control/evict"),
    { method: "POST", headers: { "sec-fetch-site": "same-origin" } },
  );
}

function makeCtx(op: string): {
  params: Promise<{ clusterId: string; op: string }>;
} {
  return { params: Promise.resolve({ clusterId: "default", op }) };
}

describe("POST /api/clusters/[clusterId]/mgmt/control/[op]", () => {
  it("returns 400 + BAD_REQUEST for unknown ops (caught before scope check)", async () => {
    // An unknown operation is refused before the session is looked at.
    const res = await POST(makeReq(), makeCtx("nuke-from-orbit"));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("BAD_REQUEST");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 403 FORBIDDEN when the session lacks admin scope", async () => {
    vi.mocked(activeSession).mockResolvedValueOnce({
      clusterId: "default",
      session: { token: "tok", identity: "ro", scopes: ["read"] },
    });
    const res = await POST(makeReq(), makeCtx("evict"));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FORBIDDEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 403 FORBIDDEN even when the session has read+write but not admin", async () => {
    // Scopes do not imply one another: write does not include admin.
    vi.mocked(activeSession).mockResolvedValueOnce({
      clusterId: "default",
      session: { token: "tok", identity: "rw", scopes: ["read", "write"] },
    });
    const res = await POST(makeReq(), makeCtx("clear"));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FORBIDDEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards /evict to the mgmt port when the session has admin scope", async () => {
    vi.mocked(activeSession).mockResolvedValueOnce({
      clusterId: "default",
      session: {
        token: "tok",
        identity: "ops",
        scopes: ["read", "write", "admin"],
      },
    });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }));

    const res = await POST(makeReq(), makeCtx("evict"));
    expect(res.status).toBe(202);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "http://cache:8081/evict",
    );
    // The user's token goes to the cache.
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer tok");
  });

  it("forwards /clear and /trigger-expiration with admin scope", async () => {
    for (const op of ["clear", "trigger-expiration"]) {
      vi.mocked(activeSession).mockResolvedValueOnce({
        clusterId: "default",
        session: { token: "tok", identity: "ops", scopes: ["admin"] },
      });
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
      const res = await POST(makeReq(), makeCtx(op));
      expect(res.status).toBe(200);
      expect(String(fetchMock.mock.calls.at(-1)?.[0])).toBe(
        `http://cache:8081/${op}`,
      );
    }
  });

  it("surfaces upstream 502 when the cache mgmt port is unreachable", async () => {
    vi.mocked(activeSession).mockResolvedValueOnce({
      clusterId: "default",
      session: { token: "tok", identity: "ops", scopes: ["admin"] },
    });
    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const res = await POST(makeReq(), makeCtx("evict"));
    expect(res.status).toBe(502);
  });
});
