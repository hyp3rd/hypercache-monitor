import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxyToCache } from "./proxy";

vi.mock("@/lib/auth/session", () => ({ activeSession: vi.fn() }));

vi.mock("@/lib/clusters/registry", () => ({
  getCluster: vi.fn(),
  DEFAULT_CLUSTER_ID: "default",
  listClusters: vi.fn(() => []),
}));

const { activeSession } = await import("@/lib/auth/session");
const { getCluster } = await import("@/lib/clusters/registry");

// A stubbed global, not a spy: resetting a spy restores the real fetch, and
// a test that forgot to queue a response would then reach the network.
const fetchMock = vi.fn();

const baseCluster = {
  id: "default",
  name: "Local cluster",
  apiBaseUrl: "http://cache:8080",
  mgmtBaseUrl: "http://cache:8081",
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);

  vi.mocked(activeSession).mockReset();
  vi.mocked(getCluster).mockReset();
  fetchMock.mockReset();

  vi.mocked(activeSession).mockResolvedValue({
    clusterId: "default",
    session: {
      token: "session-token",
      identity: "default",
      scopes: ["read", "write", "admin"],
    },
  });
  vi.mocked(getCluster).mockReturnValue(baseCluster);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeReq(opts: {
  method?: string;
  origin?: string;
  path?: string;
  headers?: Record<string, string>;
  body?: string;
}): NextRequest {
  const origin = opts.origin ?? "http://localhost:3000";
  const path = opts.path ?? "/api/clusters/default/mgmt/cluster/members";
  const url = new URL(path, origin);
  const headers = new Headers(opts.headers ?? {});
  if (opts.origin && !headers.has("origin")) {
    headers.set("origin", opts.origin);
  }
  return new NextRequest(url, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body,
  });
}

describe("proxyToCache", () => {
  it("returns 401 when no active session", async () => {
    vi.mocked(activeSession).mockResolvedValueOnce(null);
    const res = await proxyToCache(makeReq({}), {
      target: "mgmt",
      clusterId: "default",
      segments: ["cluster", "members"],
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("UNAUTHORIZED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a request for a cluster other than the session's active one", async () => {
    // A tab that still shows cluster A after another tab switched to B.
    const res = await proxyToCache(makeReq({ method: "POST" }), {
      target: "mgmt",
      clusterId: "another",
      segments: ["clear"],
      requiredScope: "admin",
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("CLUSTER_MISMATCH");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 403 FORBIDDEN when required scope is missing", async () => {
    vi.mocked(activeSession).mockResolvedValueOnce({
      clusterId: "default",
      session: { token: "tok", identity: "ro", scopes: ["read"] },
    });
    const res = await proxyToCache(makeReq({}), {
      target: "mgmt",
      clusterId: "default",
      segments: ["evict"],
      requiredScope: "admin",
    });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FORBIDDEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 403 CSRF when Sec-Fetch-Site reports a cross-site request", async () => {
    const res = await proxyToCache(
      makeReq({ method: "POST", headers: { "sec-fetch-site": "cross-site" } }),
      { target: "api", clusterId: "default", segments: ["v1", "cache", "k"] },
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 403 CSRF when Sec-Fetch-Site reports a same-site (different-origin) request", async () => {
    const res = await proxyToCache(
      makeReq({ method: "POST", headers: { "sec-fetch-site": "same-site" } }),
      { target: "api", clusterId: "default", segments: ["v1", "cache", "k"] },
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("permits mutating verbs when Sec-Fetch-Site is same-origin", async () => {
    fetchMock.mockResolvedValueOnce(new Response("[]", { status: 200 }));
    const res = await proxyToCache(
      makeReq({ method: "POST", headers: { "sec-fetch-site": "same-origin" } }),
      { target: "api", clusterId: "default", segments: ["v1", "cache", "k"] },
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("falls back to Origin/Host comparison when Sec-Fetch-Site is absent", async () => {
    const res = await proxyToCache(
      makeReq({
        method: "POST",
        headers: { origin: "http://attacker.example", host: "localhost:3000" },
      }),
      { target: "api", clusterId: "default", segments: ["v1", "cache", "k"] },
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards GETs upstream with bearer + X-Request-Id and strips Cookie/Host", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const res = await proxyToCache(
      makeReq({
        headers: {
          cookie: "hcm_session=should-not-leak",
          host: "spoofed.example",
          "x-custom": "preserved",
        },
      }),
      {
        target: "mgmt",
        clusterId: "default",
        segments: ["cluster", "members"],
      },
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();

    const [calledUrl, init] = fetchMock.mock.calls[0]!;
    expect(String(calledUrl)).toBe("http://cache:8081/cluster/members");

    const sentHeaders = init?.headers as Headers;
    expect(sentHeaders.get("authorization")).toBe("Bearer session-token");
    expect(sentHeaders.get("x-request-id")).toBeTruthy();
    expect(sentHeaders.get("cookie")).toBeNull();
    expect(sentHeaders.get("host")).toBeNull();
    expect(sentHeaders.get("x-custom")).toBe("preserved");
  });

  it("preserves caller-supplied X-Request-Id rather than generating a new one", async () => {
    fetchMock.mockResolvedValueOnce(new Response("[]", { status: 200 }));
    await proxyToCache(
      makeReq({ headers: { "x-request-id": "trace-abc-123" } }),
      { target: "mgmt", clusterId: "default", segments: ["health"] },
    );
    const sentHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(sentHeaders.get("x-request-id")).toBe("trace-abc-123");
  });

  it("surfaces 502 UPSTREAM_FAILURE when fetch throws", async () => {
    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const res = await proxyToCache(makeReq({}), {
      target: "mgmt",
      clusterId: "default",
      segments: ["cluster", "members"],
    });
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe("UPSTREAM_FAILURE");
  });

  it("returns 500 CLUSTER_GONE when registry resolves to undefined", async () => {
    vi.mocked(getCluster).mockReturnValueOnce(undefined);
    const res = await proxyToCache(makeReq({}), {
      target: "mgmt",
      clusterId: "default",
      segments: ["cluster", "members"],
    });
    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe("CLUSTER_GONE");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("targets the api base URL when target=api, mgmt base URL when target=mgmt", async () => {
    fetchMock.mockResolvedValueOnce(new Response("[]", { status: 200 }));
    await proxyToCache(makeReq({}), {
      target: "api",
      clusterId: "default",
      segments: ["v1", "cache", "k"],
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "http://cache:8080/v1/cache/k",
    );

    fetchMock.mockResolvedValueOnce(new Response("[]", { status: 200 }));
    await proxyToCache(makeReq({}), {
      target: "mgmt",
      clusterId: "default",
      segments: ["stats"],
    });
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(
      "http://cache:8081/stats",
    );
  });

  it("propagates query strings from the inbound request to upstream", async () => {
    fetchMock.mockResolvedValueOnce(new Response("[]", { status: 200 }));
    await proxyToCache(
      makeReq({
        path: "/api/clusters/default/mgmt/dist/owners?key=foo&limit=10",
      }),
      { target: "mgmt", clusterId: "default", segments: ["dist", "owners"] },
    );
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.searchParams.get("key")).toBe("foo");
    expect(url.searchParams.get("limit")).toBe("10");
  });

  it("sends a key holding reserved characters as one path segment", async () => {
    for (const key of ["page:/docs/a", "a?b", "50%", "a#b", "sp ace"]) {
      fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
      await proxyToCache(makeReq({}), {
        target: "api",
        clusterId: "default",
        segments: ["v1", "cache", key],
      });
      const url = new URL(String(fetchMock.mock.lastCall?.[0]));
      expect(url.pathname).toBe(`/v1/cache/${encodeURIComponent(key)}`);
      expect(url.search).toBe("");
      expect(url.hash).toBe("");
    }
  });

  it("refuses a path that would resolve to another route", async () => {
    for (const segments of [
      ["v1", "cache", ".."],
      ["v1", "cache", "."],
      ["v1", "", "x"],
      [],
    ]) {
      const res = await proxyToCache(makeReq({}), {
        target: "api",
        clusterId: "default",
        segments,
      });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe("BAD_REQUEST");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("a cache that does not answer", () => {
    // A fetch that never settles on its own, like a request to a node
    // that accepted the connection and then hangs.
    const hanging = (_url: unknown, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      });

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("gives up on a read after eight seconds with 504", async () => {
      fetchMock.mockImplementationOnce(hanging);
      const pending = proxyToCache(makeReq({}), {
        target: "mgmt",
        clusterId: "default",
        segments: ["cluster", "members"],
      });

      await vi.advanceTimersByTimeAsync(7_900);
      await expect(
        Promise.race([pending, Promise.resolve("still waiting")]),
      ).resolves.toBe("still waiting");

      await vi.advanceTimersByTimeAsync(200);
      const res = await pending;
      expect(res.status).toBe(504);
      expect((await res.json()).code).toBe("UPSTREAM_TIMEOUT");
    });

    it("waits longer for a write", async () => {
      fetchMock.mockImplementationOnce(hanging);
      const pending = proxyToCache(
        makeReq({
          method: "POST",
          headers: { "sec-fetch-site": "same-origin" },
        }),
        {
          target: "api",
          clusterId: "default",
          segments: ["v1", "cache", "batch", "put"],
        },
      );

      await vi.advanceTimersByTimeAsync(20_000);
      await expect(
        Promise.race([pending, Promise.resolve("still waiting")]),
      ).resolves.toBe("still waiting");

      await vi.advanceTimersByTimeAsync(10_100);
      expect((await pending).status).toBe(504);
    });

    it("takes the time limit a route asks for", async () => {
      fetchMock.mockImplementationOnce(hanging);
      const pending = proxyToCache(makeReq({}), {
        target: "mgmt",
        clusterId: "default",
        segments: ["cluster", "members"],
        timeoutMs: 1_000,
      });
      await vi.advanceTimersByTimeAsync(1_100);
      expect((await pending).status).toBe(504);
    });

    it("does not cut off an answer that has started, however long it runs", async () => {
      let passedSignal: AbortSignal | undefined;
      fetchMock.mockImplementationOnce(
        async (_url: unknown, init: RequestInit) => {
          passedSignal = init.signal ?? undefined;
          return new Response("event: members\n\n", { status: 200 });
        },
      );
      const res = await proxyToCache(makeReq({}), {
        target: "mgmt",
        clusterId: "default",
        segments: ["cluster", "events"],
      });

      await vi.advanceTimersByTimeAsync(60_000);
      expect(res.status).toBe(200);
      expect(passedSignal?.aborted).toBe(false);
    });
  });
});
