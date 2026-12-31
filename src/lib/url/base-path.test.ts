import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("withBasePath", () => {
  it("leaves a path alone when the app is served at the root", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "");
    const { withBasePath } = await import("./base-path");
    expect(withBasePath("/api/auth/login")).toBe("/api/auth/login");
  });

  it("puts the prefix in front when the app is served under one", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/monitor");
    const { withBasePath } = await import("./base-path");
    expect(withBasePath("/api/auth/login")).toBe("/monitor/api/auth/login");
  });
});
