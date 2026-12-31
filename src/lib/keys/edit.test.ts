import type { ItemEnvelope } from "@/lib/api/keys";
import { describe, expect, it } from "vitest";
import { bodyToStore, editorDefaults } from "./edit";

const item = (over: Partial<ItemEnvelope>): ItemEnvelope => ({
  key: "k",
  value: btoa("hello"),
  value_encoding: "base64",
  version: 1,
  node: "node-1",
  owners: ["node-1"],
  ...over,
});

describe("editorDefaults", () => {
  it("starts a new key empty", () => {
    expect(editorDefaults(undefined)).toEqual({
      text: "",
      original: null,
      ttl: "",
    });
  });

  it("starts from the text of the current value", () => {
    expect(editorDefaults(item({})).text).toBe("hello");
    expect(editorDefaults(item({})).original).toBeNull();
  });

  it("keeps a binary value aside instead of showing it as text", () => {
    const defaults = editorDefaults(item({ value: "/wD+" }));
    expect(defaults.text).toBe("");
    expect(defaults.original).toEqual(new Uint8Array([0xff, 0x00, 0xfe]));
  });

  it("takes the time left from ttl_ms, which no clock difference can distort", () => {
    // expires_at lies in the past for a browser whose clock runs ahead.
    const defaults = editorDefaults(
      item({ ttl_ms: 44_988, expires_at: "2000-01-01T00:00:00Z" }),
    );
    expect(defaults.ttl).toBe("44s");
  });

  it("leaves the time to live empty for a key that does not expire", () => {
    expect(editorDefaults(item({})).ttl).toBe("");
  });
});

describe("bodyToStore", () => {
  const original = new Uint8Array([0xff, 0x00, 0xfe]);
  const file = new File(["from a file"], "value.bin");

  it("prefers a chosen file", () => {
    expect(bodyToStore({ file, text: "typed", original })).toBe(file);
  });

  it("sends typed text", () => {
    expect(bodyToStore({ file: null, text: "typed", original })).toBe("typed");
  });

  it("keeps a binary value when nothing replaces it", () => {
    const body = bodyToStore({ file: null, text: "", original });
    expect(new Uint8Array(body as ArrayBuffer)).toEqual(original);
  });

  it("stores an empty value when that is what was typed", () => {
    expect(bodyToStore({ file: null, text: "", original: null })).toBe("");
  });
});
