import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Each test stubs the environment and then imports the module again: it
// validates when it is evaluated, and `vi.resetModules()` makes that
// happen once per test.

const VALID_SECRET = "x".repeat(48); // satisfies min(32) — generated value-shape, not a real secret

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("env/server runtime mode", () => {
  it("throws on missing IRON_SESSION_SECRET, the only variable the schema requires", async () => {
    // The cluster URLs are optional here: the cluster loader checks that
    // some source of clusters is configured.
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "");
    vi.stubEnv("HYPERCACHE_MONITOR_CLUSTERS", "");
    vi.stubEnv("IRON_SESSION_SECRET", "");

    await expect(import("./server")).rejects.toThrow(
      /Invalid environment for hypercache-monitor/,
    );
  });

  it("says which variable is not set and where to set it", async () => {
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("IRON_SESSION_SECRET", undefined);

    const failure = await import("./server").then(
      () => null,
      (err: Error) => err.message,
    );
    expect(failure).toContain("IRON_SESSION_SECRET is not set");
    expect(failure).not.toContain("received undefined");
    expect(failure).toContain(".env.local");
    expect(failure).toContain("make dev");
  });

  it("throws when IRON_SESSION_SECRET is too short (zod min(32))", async () => {
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", "too-short");

    await expect(import("./server")).rejects.toThrow(/IRON_SESSION_SECRET/);
  });

  it("loads with parsed values + applied defaults when env is valid", async () => {
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("NODE_ENV", "test");

    const { serverEnv } = await import("./server");
    expect(serverEnv.HYPERCACHE_API_URL).toBe("http://cache:8080");
    expect(serverEnv.HYPERCACHE_MGMT_URL).toBe("http://cache:8081");
    expect(serverEnv.IRON_SESSION_SECRET).toBe(VALID_SECRET);
    // The schema's default.
    expect(serverEnv.IRON_SESSION_COOKIE_NAME).toBe("hcm_session");
  });

  it("rejects malformed URLs (zod .url())", async () => {
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "not-a-url");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);

    await expect(import("./server")).rejects.toThrow(/HYPERCACHE_API_URL/);
  });
});

describe("env/server OIDC config", () => {
  // Removes the variables outright. `vi.stubEnv(name, "")` would leave an
  // empty string, which the schema takes for a value and rejects.
  const clearOIDCEnv = () => {
    delete process.env.AUTH_OIDC_ISSUER;
    delete process.env.AUTH_OIDC_CLIENT_ID;
    delete process.env.AUTH_OIDC_CLIENT_SECRET;
    delete process.env.AUTH_OIDC_PROVIDER_NAME;
    delete process.env.AUTH_OIDC_SCOPES;
    delete process.env.AUTH_SECRET;
    delete process.env.AUTH_URL;
  };

  it("loads cleanly when no AUTH_OIDC_* vars are set (OIDC disabled is the default)", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);

    const { serverEnv } = await import("./server");
    expect(serverEnv.AUTH_OIDC_ISSUER).toBeUndefined();
    // The defaults are there whether or not OIDC is on.
    expect(serverEnv.AUTH_OIDC_PROVIDER_NAME).toBe("Identity Provider");
    expect(serverEnv.AUTH_OIDC_SCOPES).toBe("openid profile email");
  });

  it("rejects partial OIDC config (issuer set but client_id missing)", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    // No client ID, client secret or AUTH_SECRET.

    await expect(import("./server")).rejects.toThrow(/AUTH_OIDC_CLIENT_ID/);
  });

  it("rejects partial OIDC config (issuer + client_id, missing client_secret)", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);

    await expect(import("./server")).rejects.toThrow(/AUTH_OIDC_CLIENT_SECRET/);
  });

  it("rejects when AUTH_SECRET is too short (zod min(32))", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", "too-short");

    await expect(import("./server")).rejects.toThrow(/AUTH_SECRET/);
  });

  it("loads cleanly with full OIDC config", async () => {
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

    const { serverEnv } = await import("./server");
    expect(serverEnv.AUTH_OIDC_ISSUER).toBe("https://idp.example.com");
    expect(serverEnv.AUTH_OIDC_CLIENT_ID).toBe("client-abc");
    expect(serverEnv.AUTH_OIDC_CLIENT_SECRET).toBe("client-secret-xyz");
    expect(serverEnv.AUTH_OIDC_PROVIDER_NAME).toBe("Acme SSO");
    expect(serverEnv.AUTH_OIDC_SCOPES).toBe(
      "openid profile email cache_scopes",
    );
    expect(serverEnv.AUTH_SECRET).toBe(VALID_SECRET);
  });

  it("rejects malformed AUTH_OIDC_ISSUER (zod .url())", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "not-a-url");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);

    await expect(import("./server")).rejects.toThrow(/AUTH_OIDC_ISSUER/);
  });

  it("requires AUTH_URL when OIDC is enabled in production", async () => {
    // Without AUTH_URL behind a proxy, auth.js would send the provider a
    // redirect_uri built from the listen address.
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);
    // No AUTH_URL.

    await expect(import("./server")).rejects.toThrow(/AUTH_URL/);
  });

  it("does not require AUTH_URL outside production (dev / test)", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_OIDC_ISSUER", "https://idp.example.com");
    vi.stubEnv("AUTH_OIDC_CLIENT_ID", "client-abc");
    vi.stubEnv("AUTH_OIDC_CLIENT_SECRET", "client-secret-xyz");
    vi.stubEnv("AUTH_SECRET", VALID_SECRET);

    const { serverEnv } = await import("./server");
    expect(serverEnv.AUTH_URL).toBeUndefined();
  });

  it("rejects malformed AUTH_URL (zod .url())", async () => {
    clearOIDCEnv();
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("HYPERCACHE_API_URL", "http://cache:8080");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "http://cache:8081");
    vi.stubEnv("IRON_SESSION_SECRET", VALID_SECRET);
    vi.stubEnv("AUTH_URL", "monitor.example.com"); // missing scheme

    await expect(import("./server")).rejects.toThrow(/AUTH_URL/);
  });
});

describe("env/server build phase", () => {
  it("skips validation when NEXT_PHASE=phase-production-build, even with empty env", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    vi.stubEnv("HYPERCACHE_API_URL", "");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "");
    vi.stubEnv("IRON_SESSION_SECRET", "");

    // `serverEnv` is then the raw environment; a server validates it when
    // it starts.
    await expect(import("./server")).resolves.toBeDefined();
  });

  it("does not skip validation for unrelated NEXT_PHASE values (e.g. phase-production-server)", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    vi.stubEnv("HYPERCACHE_API_URL", "");
    vi.stubEnv("HYPERCACHE_MGMT_URL", "");
    vi.stubEnv("IRON_SESSION_SECRET", "");

    await expect(import("./server")).rejects.toThrow(
      /Invalid environment for hypercache-monitor/,
    );
  });
});
