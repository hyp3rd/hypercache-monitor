import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// These check the configuration auth.js is given and the token refresh
// in its jwt callback. They do not run auth.js itself.

const VALID_SECRET = "x".repeat(48); // satisfies min(32) — generated value-shape, not a real secret

const clearOIDCEnv = () => {
  delete process.env.AUTH_OIDC_ISSUER;
  delete process.env.AUTH_OIDC_CLIENT_ID;
  delete process.env.AUTH_OIDC_CLIENT_SECRET;
  delete process.env.AUTH_OIDC_PROVIDER_NAME;
  delete process.env.AUTH_OIDC_SCOPES;
  delete process.env.AUTH_SECRET;
};

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isOIDCEnabled", () => {
  it("is false when AUTH_OIDC_ISSUER is unset", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);

    const { isOIDCEnabled } = await import("./oidc");
    expect(isOIDCEnabled).toBe(false);
  });

  it("is true when AUTH_OIDC_ISSUER + the rest are set", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);

    const { isOIDCEnabled } = await import("./oidc");
    expect(isOIDCEnabled).toBe(true);
  });
});

describe("makeAuthConfig", () => {
  it("returns a config wired to the generic OIDC provider when env is full", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_OIDC_PROVIDER_NAME", "Acme SSO");
    vi.stubEnv("AUTH_OIDC_SCOPES", "openid profile email cache_scopes");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);

    const { makeAuthConfig } = await import("./oidc");
    const cfg = makeAuthConfig();

    expect(cfg.providers).toHaveLength(1);
    const provider = cfg.providers[0] as unknown as Record<string, unknown> & {
      authorization?: { params?: { scope?: string } };
    };
    expect(provider.id).toBe("oidc");
    expect(provider.name).toBe("Acme SSO");
    expect(provider.type).toBe("oidc");
    expect(provider.issuer).toBe("https://idp.example.com");
    expect(provider.clientId).toBe("client-abc");
    expect(provider.clientSecret).toBe("client-secret-xyz");
    expect(provider.wellKnown).toBe(
      "https://idp.example.com/.well-known/openid-configuration",
    );
    expect(provider.authorization?.params?.scope).toBe(
      "openid profile email cache_scopes",
    );

    expect(cfg.session?.strategy).toBe("jwt");

    expect(typeof cfg.callbacks?.jwt).toBe("function");
    expect(typeof cfg.callbacks?.session).toBe("function");

    expect(cfg.secret).toBe(VALID_SECRET);
  });

  it("trustHost is true regardless of NODE_ENV (auth.js v5 CSRF gate needs it)", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);

    const { makeAuthConfig } = await import("./oidc");
    expect(makeAuthConfig().trustHost).toBe(true);
  });
});

describe("jwt callback (token refresh)", () => {
  // The callback is taken from `makeAuthConfig()` and called directly.

  const setOIDCEnv = () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);
  };

  type JwtCallback = (args: {
    token: Record<string, unknown>;
    account?: {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
    } | null;
  }) => Promise<Record<string, unknown>> | Record<string, unknown>;

  const loadJwtCallback = async (): Promise<JwtCallback> => {
    const { makeAuthConfig } = await import("./oidc");
    const cb = makeAuthConfig().callbacks?.jwt;
    if (typeof cb !== "function") {
      throw new Error("jwt callback missing");
    }
    return cb as unknown as JwtCallback;
  };

  it("first call (account set) copies access/refresh/expires onto the JWT", async () => {
    setOIDCEnv();
    const jwt = await loadJwtCallback();

    const result = await jwt({
      token: {},
      account: {
        access_token: "first-access",
        refresh_token: "first-refresh",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      },
    });

    expect(result.accessToken).toBe("first-access");
    expect(result.refreshToken).toBe("first-refresh");
    expect(typeof result.expiresAt).toBe("number");
    expect(result.error).toBeUndefined();
  });

  it("subsequent call within validity passes the token through unchanged", async () => {
    setOIDCEnv();
    const jwt = await loadJwtCallback();

    const future = Math.floor(Date.now() / 1000) + 600;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await jwt({
      token: {
        accessToken: "valid-token",
        refreshToken: "valid-refresh",
        expiresAt: future,
        custom: "preserved",
      },
    });

    // The provider is not contacted.
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.accessToken).toBe("valid-token");
    expect(result.custom).toBe("preserved");
    fetchSpy.mockRestore();
  });

  it("expired token triggers refresh via discovery + token endpoint", async () => {
    setOIDCEnv();
    const jwt = await loadJwtCallback();

    const past = Math.floor(Date.now() / 1000) - 60;
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url =
          typeof input === "string" ? input : (input as URL).toString();
        if (url.endsWith("/.well-known/openid-configuration")) {
          return new Response(
            JSON.stringify({
              token_endpoint: "https://idp.example.com/oauth/token",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url === "https://idp.example.com/oauth/token") {
          return new Response(
            JSON.stringify({
              access_token: "refreshed-access",
              refresh_token: "rotated-refresh",
              expires_in: 3600,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        throw new Error(`unexpected fetch: ${url}`);
      });

    const result = await jwt({
      token: {
        accessToken: "stale-access",
        refreshToken: "old-refresh",
        expiresAt: past,
      },
    });

    expect(result.accessToken).toBe("refreshed-access");
    // The new refresh token replaces the old one.
    expect(result.refreshToken).toBe("rotated-refresh");
    expect(result.error).toBeUndefined();
    fetchMock.mockRestore();
  });

  it("refresh failure stamps error: RefreshAccessTokenError on the token", async () => {
    setOIDCEnv();
    const jwt = await loadJwtCallback();

    const past = Math.floor(Date.now() / 1000) - 60;
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url =
          typeof input === "string" ? input : (input as URL).toString();
        if (url.endsWith("/.well-known/openid-configuration")) {
          return new Response(
            JSON.stringify({
              token_endpoint: "https://idp.example.com/oauth/token",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        // The provider rejects the refresh.
        return new Response(JSON.stringify({ error: "invalid_grant" }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      });
    const warnSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await jwt({
      token: {
        accessToken: "stale-access",
        refreshToken: "revoked-refresh",
        expiresAt: past,
      },
    });

    expect(result.error).toBe("RefreshAccessTokenError");
    // The old token stays, marked; `activeSession` reads that as signed out.
    expect(result.accessToken).toBe("stale-access");

    fetchMock.mockRestore();
    warnSpy.mockRestore();
  });

  it("missing refresh_token on an expired token short-circuits to error (no fetch)", async () => {
    setOIDCEnv();
    const jwt = await loadJwtCallback();

    const past = Math.floor(Date.now() / 1000) - 60;
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await jwt({
      token: { accessToken: "stale-access", expiresAt: past },
    });

    expect(result.error).toBe("RefreshAccessTokenError");
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("falls back to account.expires_in when account.expires_at is missing", async () => {
    // Some providers send only `expires_in`.
    setOIDCEnv();
    const jwt = await loadJwtCallback();

    const result = await jwt({
      token: {},
      account: {
        access_token: "fresh-access",
        refresh_token: "fresh-refresh",
        expires_in: 3600,
      } as unknown as Parameters<typeof jwt>[0]["account"],
    });

    expect(typeof result.expiresAt).toBe("number");
    // About an hour ahead.
    const nowSec = Math.floor(Date.now() / 1000);
    expect(result.expiresAt).toBeGreaterThan(nowSec + 3000);
  });

  it("token without expiresAt is passed through unchanged (no refresh blind-fire)", async () => {
    // Refreshing a token of unknown expiry on every read would spend a
    // refresh token each time.
    setOIDCEnv();
    const jwt = await loadJwtCallback();

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await jwt({
      token: { accessToken: "no-expiry-info", refreshToken: "rt" },
    });

    expect(result.accessToken).toBe("no-expiry-info");
    expect(result.error).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

// Two ways the same refresh token gets presented twice: session reads
// that overlap, and a request that still carries the old token just
// after another one rotated it. A provider that rotates refresh tokens
// rejects the second use, so the token endpoint must be called once.
describe("jwt callback (refresh deduplication)", () => {
  const VALID_SECRET_RACE = "x".repeat(48);

  const clearOIDCEnvRace = () => {
    delete process.env.AUTH_OIDC_ISSUER;
    delete process.env.AUTH_OIDC_CLIENT_ID;
    delete process.env.AUTH_OIDC_CLIENT_SECRET;
    delete process.env.AUTH_OIDC_PROVIDER_NAME;
    delete process.env.AUTH_OIDC_SCOPES;
    delete process.env.AUTH_SECRET;
  };

  const setOIDCEnvRace = () => {
    clearOIDCEnvRace();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET_RACE);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET_RACE);
  };

  type JwtCallback = (args: {
    token: Record<string, unknown>;
    account?: {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
    } | null;
  }) => Promise<Record<string, unknown>> | Record<string, unknown>;

  const loadModule = async (): Promise<{
    jwt: JwtCallback;
    resetRefreshCachesForTests: () => void;
  }> => {
    const mod = await import("./oidc");
    const cb = mod.makeAuthConfig().callbacks?.jwt;
    if (typeof cb !== "function") {
      throw new Error("jwt callback missing");
    }
    return {
      jwt: cb as unknown as JwtCallback,
      resetRefreshCachesForTests: mod.resetRefreshCachesForTests,
    };
  };

  // A provider that serves discovery and counts the calls to its token
  // endpoint, answering each with a different pair of tokens. Typed as
  // `typeof fetch` so that it can be passed to mockImplementation.
  const mockIdP = (): {
    fetchMock: typeof fetch;
    tokenCalls: { count: number };
  } => {
    const tokenCalls = { count: 0 };
    const fetchMock: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/.well-known/openid-configuration")) {
        return new Response(
          JSON.stringify({
            token_endpoint: "https://idp.example.com/oauth/token",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === "https://idp.example.com/oauth/token") {
        tokenCalls.count += 1;
        return new Response(
          JSON.stringify({
            access_token: `refreshed-access-${tokenCalls.count}`,
            refresh_token: `rotated-refresh-${tokenCalls.count}`,
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`unexpected fetch: ${url}`);
    };
    return { fetchMock, tokenCalls };
  };

  it("concurrent jwt() calls with the same refresh_token hit the IdP exactly once", async () => {
    setOIDCEnvRace();

    const past = Math.floor(Date.now() / 1000) - 60;
    const { fetchMock, tokenCalls } = mockIdP();
    vi.spyOn(globalThis, "fetch").mockImplementation(fetchMock);

    const { jwt, resetRefreshCachesForTests } = await loadModule();
    resetRefreshCachesForTests();

    const tokenShape = {
      accessToken: "stale-access",
      refreshToken: "shared-old-refresh",
      expiresAt: past,
    };

    // As when several server components read the session in one request.
    const [a, b, c] = await Promise.all([
      jwt({ token: { ...tokenShape } }),
      jwt({ token: { ...tokenShape } }),
      jwt({ token: { ...tokenShape } }),
    ]);

    expect(a.accessToken).toBe("refreshed-access-1");
    expect(b.accessToken).toBe("refreshed-access-1");
    expect(c.accessToken).toBe("refreshed-access-1");

    expect(tokenCalls.count).toBe(1);
  });

  it("late-arrival jwt() with the OLD refresh_token reads from the rotation cache (no IdP call)", async () => {
    setOIDCEnvRace();

    const past = Math.floor(Date.now() / 1000) - 60;
    const { fetchMock, tokenCalls } = mockIdP();
    vi.spyOn(globalThis, "fetch").mockImplementation(fetchMock);

    const { jwt, resetRefreshCachesForTests } = await loadModule();
    resetRefreshCachesForTests();

    // The first request rotates the refresh token.
    const first = await jwt({
      token: {
        accessToken: "stale-access",
        refreshToken: "old-refresh",
        expiresAt: past,
      },
    });
    expect(first.accessToken).toBe("refreshed-access-1");
    expect(tokenCalls.count).toBe(1);

    // The second still carries the old one.
    const second = await jwt({
      token: {
        accessToken: "stale-access",
        refreshToken: "old-refresh",
        expiresAt: past,
      },
    });
    expect(second.accessToken).toBe("refreshed-access-1");

    expect(tokenCalls.count).toBe(1);
  });

  it("rotation cache only serves entries within the TTL window", async () => {
    setOIDCEnvRace();

    const { fetchMock, tokenCalls } = mockIdP();
    vi.spyOn(globalThis, "fetch").mockImplementation(fetchMock);

    // The clock is frozen before anything reads it, so that the token's
    // expiry and the cache's lifetime are measured against the same time.
    const baseMs = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(baseMs);
    const past = Math.floor(baseMs / 1000) - 60;

    const { jwt, resetRefreshCachesForTests } = await loadModule();
    resetRefreshCachesForTests();

    const first = await jwt({
      token: {
        accessToken: "stale-access",
        refreshToken: "old-refresh",
        expiresAt: past,
      },
    });
    expect(first.accessToken).toBe("refreshed-access-1");
    expect(tokenCalls.count).toBe(1);

    // Past the cache's 30 seconds.
    nowSpy.mockReturnValue(baseMs + 31_000);

    const second = await jwt({
      token: {
        accessToken: "stale-access",
        refreshToken: "old-refresh",
        expiresAt: past,
      },
    });

    expect(second.accessToken).toBe("refreshed-access-2");
    expect(tokenCalls.count).toBe(2);

    nowSpy.mockRestore();
  });
});
