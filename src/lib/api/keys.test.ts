import { describe, expect, it } from "vitest";
import {
  apiPath,
  deleteResponseSchema,
  itemEnvelopeSchema,
  ownersResponseSchema,
  putResponseSchema,
} from "./keys";

describe("itemEnvelopeSchema", () => {
  it("accepts a fully-populated envelope", () => {
    const fixture = {
      key: "greeting",
      value: "d29ybGQ=",
      value_encoding: "base64" as const,
      ttl_ms: 28412,
      expires_at: "2026-05-06T10:30:00Z",
      version: 1,
      origin: "node-1",
      last_updated: "2026-05-06T10:00:00Z",
      node: "node-1",
      owners: ["node-1", "node-2", "node-3"],
    };
    expect(itemEnvelopeSchema.parse(fixture)).toEqual(fixture);
  });

  it("accepts minimal envelope (no TTL / origin / last_updated)", () => {
    const fixture = {
      key: "k",
      value: "",
      value_encoding: "base64" as const,
      version: 0,
      node: "node-1",
      owners: [],
    };
    expect(itemEnvelopeSchema.parse(fixture).key).toBe("k");
  });

  it("rejects a wrong value_encoding", () => {
    const bad = {
      key: "k",
      value: "",
      value_encoding: "utf8",
      version: 0,
      node: "node-1",
      owners: [],
    };
    expect(itemEnvelopeSchema.safeParse(bad).success).toBe(false);
  });
});

describe("putResponseSchema", () => {
  it("accepts the canonical shape", () => {
    const fixture = {
      key: "k",
      stored: true,
      ttl_ms: 5000,
      bytes: 11,
      node: "node-1",
      owners: ["node-1", "node-2"],
    };
    expect(putResponseSchema.parse(fixture)).toEqual(fixture);
  });

  it("rejects negative bytes", () => {
    expect(
      putResponseSchema.safeParse({
        key: "k",
        stored: true,
        bytes: -1,
        node: "node-1",
        owners: [],
      }).success,
    ).toBe(false);
  });
});

describe("deleteResponseSchema", () => {
  it("accepts the canonical shape", () => {
    expect(
      deleteResponseSchema.parse({
        key: "k",
        deleted: true,
        node: "n",
        owners: ["n"],
      }),
    ).toBeTruthy();
  });
});

describe("ownersResponseSchema", () => {
  it("accepts the canonical shape", () => {
    expect(
      ownersResponseSchema.parse({
        key: "k",
        owners: ["a", "b", "c"],
        node: "a",
      }),
    ).toBeTruthy();
  });
});

describe("apiPath", () => {
  it("encodes a key as one segment", () => {
    expect(apiPath("default", "v1", "cache", "a:/b?c#d 50%")).toBe(
      "/api/clusters/default/api/v1/cache/a%3A%2Fb%3Fc%23d%2050%25",
    );
  });
});
