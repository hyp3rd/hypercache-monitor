import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchKeyList, listKeysResponseSchema } from "./keys-list";

describe("listKeysResponseSchema", () => {
  it("parses a page with more to come", () => {
    const parsed = listKeysResponseSchema.parse({
      keys: ["config:rate-limits"],
      next_cursor: "k.0042",
      total_matched: 329,
      node: "node-1",
    });
    expect(parsed).toEqual({
      keys: ["config:rate-limits"],
      nextCursor: "k.0042",
      totalMatched: 329,
      node: "node-1",
      partialNodes: [],
    });
  });

  it("parses the last page, whose cursor is empty", () => {
    const parsed = listKeysResponseSchema.parse({
      keys: ["user:0199", "user:0200"],
      next_cursor: "",
      total_matched: 200,
      node: "node-2",
    });
    expect(parsed.nextCursor).toBe("");
  });

  it("lists the nodes that did not answer", () => {
    const parsed = listKeysResponseSchema.parse({
      keys: [],
      next_cursor: "",
      total_matched: 0,
      node: "node-3",
      partial_nodes: ["node-5"],
    });
    expect(parsed.partialNodes).toEqual(["node-5"]);
  });

  it("ignores fields of older caches", () => {
    const parsed = listKeysResponseSchema.parse({
      keys: ["a"],
      next_cursor: "",
      total_matched: 1,
      truncated: false,
      node: "node-1",
    });
    expect(parsed.keys).toEqual(["a"]);
  });

  it("rejects a negative total", () => {
    const result = listKeysResponseSchema.safeParse({
      keys: [],
      next_cursor: "",
      total_matched: -1,
      node: "node-1",
    });
    expect(result.success).toBe(false);
  });
});

describe("fetchKeyList", () => {
  const fetchMock = vi.fn();

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const page = { keys: [], next_cursor: "", total_matched: 0, node: "node-1" };

  it("sends only the parameters that are set", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => Response.json(page));

    await fetchKeyList("default");
    expect(fetchMock.mock.lastCall?.[0]).toBe(
      "/api/clusters/default/api/v1/cache/keys",
    );

    await fetchKeyList("default", { q: "user:*", cursor: "k.abc", limit: 50 });
    const url = new URL(String(fetchMock.mock.lastCall?.[0]), "http://x");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "user:*",
      cursor: "k.abc",
      limit: "50",
    });
  });

  it("raises the cache's error with its code", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { error: "invalid pattern", code: "BAD_REQUEST" },
        { status: 400 },
      ),
    );
    await expect(fetchKeyList("default", { q: "[" })).rejects.toMatchObject({
      status: 400,
      code: "BAD_REQUEST",
      message: "invalid pattern",
    });
  });
});
