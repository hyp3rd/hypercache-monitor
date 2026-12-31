import { describe, expect, it } from "vitest";
import { CacheApiError, readApiError, sessionFault } from "./errors";

describe("readApiError", () => {
  it("reads the cache's error envelope", async () => {
    const err = await readApiError(
      Response.json(
        { error: "key not found", code: "NOT_FOUND" },
        { status: 404 },
      ),
    );
    expect(err).toBeInstanceOf(CacheApiError);
    expect(err).toMatchObject({
      status: 404,
      code: "NOT_FOUND",
      message: "key not found",
    });
  });

  it("reads an envelope without a code", async () => {
    const err = await readApiError(
      Response.json({ error: "timeout must be a duration" }, { status: 400 }),
    );
    expect(err).toMatchObject({
      status: 400,
      code: "UNKNOWN",
      message: "timeout must be a duration",
    });
  });

  it("reads a short plain-text body", async () => {
    const err = await readApiError(
      new Response("Not Found\n", { status: 404 }),
    );
    expect(err.message).toBe("Not Found");
  });

  it("does not show a page of HTML as the message", async () => {
    const err = await readApiError(
      new Response("<html><body><h1>502 Bad Gateway</h1></body></html>", {
        status: 502,
        headers: { "content-type": "text/html" },
      }),
    );
    expect(err.message).toBe("HTTP 502");
  });

  it("falls back to the status for an empty body", async () => {
    const err = await readApiError(new Response(null, { status: 503 }));
    expect(err.message).toBe("HTTP 503");
  });
});

describe("sessionFault", () => {
  it("recognizes a session that is gone", () => {
    expect(
      sessionFault(
        new CacheApiError(401, "UNAUTHORIZED", "no active cluster session"),
      ),
    ).toBe("signed-out");
    expect(
      sessionFault(new CacheApiError(401, "UNKNOWN", "Unauthorized")),
    ).toBe("signed-out");
  });

  it("recognizes a tab that shows another cluster than the session's", () => {
    expect(
      sessionFault(
        new CacheApiError(409, "CLUSTER_MISMATCH", "another cluster"),
      ),
    ).toBe("cluster-changed");
  });

  it("leaves every other failure alone", () => {
    expect(sessionFault(new CacheApiError(403, "FORBIDDEN", "no"))).toBeNull();
    expect(sessionFault(new CacheApiError(404, "NOT_FOUND", "no"))).toBeNull();
    expect(sessionFault(new CacheApiError(409, "CONFLICT", "no"))).toBeNull();
    expect(sessionFault(new TypeError("fetch failed"))).toBeNull();
    expect(sessionFault(null)).toBeNull();
  });
});
