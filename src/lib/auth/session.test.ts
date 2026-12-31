import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `activeSession` for the two kinds of session: a pasted token comes back
// as stored, and a session from the identity provider takes its token
// from auth.js on every call.

const VALID_SECRET = "x".repeat(48);

const setOIDCEnv = () => {
  process.env.NEXT_PHASE = "";
  process.env.HYPERCACHE_API_URL = "http://cache:8080";
  process.env.HYPERCACHE_MGMT_URL = "http://cache:8081";
  process.env.IRON_SESSION_SECRET = VALID_SECRET;
  process.env.AUTH_OIDC_ISSUER = "https://idp.example.com";
  process.env.AUTH_OIDC_CLIENT_ID = "client-abc";
  process.env.AUTH_OIDC_CLIENT_SECRET = "client-secret-xyz";
  process.env.AUTH_SECRET = VALID_SECRET;
};

const clearOIDCEnv = () => {
  delete process.env.AUTH_OIDC_ISSUER;
  delete process.env.AUTH_OIDC_CLIENT_ID;
  delete process.env.AUTH_OIDC_CLIENT_SECRET;
  delete process.env.AUTH_OIDC_PROVIDER_NAME;
  delete process.env.AUTH_OIDC_SCOPES;
  delete process.env.AUTH_SECRET;
  delete process.env.AUTH_URL;
};

const sessionData: {
  activeClusterId?: string;
  sessions?: Record<string, unknown>;
} = {};

vi.mock("iron-session", () => ({
  getIronSession: vi.fn(async () => sessionData),
}));

vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({}) as never) }));

const authMock = vi.fn();
vi.mock("./oidc", () => ({ auth: () => authMock(), isOIDCEnabled: true }));

beforeEach(() => {
  authMock.mockReset();
});

afterEach(() => {
  vi.resetModules();
});

describe("activeSession bridge", () => {
  it("returns a static-bearer session unchanged (does not call auth.js)", async () => {
    setOIDCEnv();
    sessionData.activeClusterId = "default";
    sessionData.sessions = {
      default: {
        token: "static-token",
        identity: "ops",
        scopes: ["read", "write"],
        source: "static",
      },
    };

    const { activeSession } = await import("./session");
    const result = await activeSession();

    expect(result?.session.token).toBe("static-token");
    expect(authMock).not.toHaveBeenCalled();
  });

  it("overlays an OIDC session with the current auth.js access token (refresh propagation)", async () => {
    setOIDCEnv();
    sessionData.activeClusterId = "default";
    sessionData.sessions = {
      default: {
        token: "stale-stored",
        identity: "alice",
        scopes: ["read"],
        source: "oidc",
      },
    };
    authMock.mockResolvedValueOnce({ accessToken: "freshly-refreshed" });

    const { activeSession } = await import("./session");
    const result = await activeSession();

    expect(result?.session.token).toBe("freshly-refreshed");
    expect(result?.session.identity).toBe("alice");
    expect(result?.session.scopes).toEqual(["read"]);
  });

  it("returns null on RefreshAccessTokenError so the proxy 401s and the operator bounces to /login", async () => {
    setOIDCEnv();
    sessionData.activeClusterId = "default";
    sessionData.sessions = {
      default: {
        token: "stale-stored",
        identity: "alice",
        scopes: ["read"],
        source: "oidc",
      },
    };
    authMock.mockResolvedValueOnce({
      accessToken: "stale-stored",
      error: "RefreshAccessTokenError",
    });

    const { activeSession } = await import("./session");
    const result = await activeSession();

    expect(result).toBeNull();
  });

  it("returns null when source=oidc and auth.js has no accessToken (auth.js cookie expired/cleared)", async () => {
    // An OIDC session stores no token of its own.
    setOIDCEnv();
    sessionData.activeClusterId = "default";
    sessionData.sessions = {
      default: {
        token: "",
        identity: "alice",
        scopes: ["read"],
        source: "oidc",
      },
    };
    authMock.mockResolvedValueOnce(null);

    const { activeSession } = await import("./session");
    const result = await activeSession();

    expect(result).toBeNull();
  });

  it("when OIDC is disabled at env layer for an OIDC-sourced binding, returns null (orphaned session)", async () => {
    // With OIDC switched off there is nowhere to get the token from.
    clearOIDCEnv();
    process.env.NEXT_PHASE = "";
    process.env.HYPERCACHE_API_URL = "http://cache:8080";
    process.env.HYPERCACHE_MGMT_URL = "http://cache:8081";
    process.env.IRON_SESSION_SECRET = VALID_SECRET;

    sessionData.activeClusterId = "default";
    sessionData.sessions = {
      default: { token: "", identity: "ops", scopes: ["read"], source: "oidc" },
    };

    const { activeSession } = await import("./session");
    const result = await activeSession();

    expect(result).toBeNull();
    expect(authMock).not.toHaveBeenCalled();
  });
});
