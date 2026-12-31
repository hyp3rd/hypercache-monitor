import { describe, expect, it } from "vitest";
import { xxhash64 } from "./xxhash64";

// Reference values from github.com/cespare/xxhash/v2, the library the
// cache hashes keys with.
// cspell:ignore cespare héllo wörld
const vectors: Array<[string, string]> = [
  ["", "ef46db3751d8e999"],
  ["a", "d24ec4f1a98c6e5b"],
  ["abc", "44bc2cf5ad770999"],
  ["greeting", "e7c5ca42cd4bed7f"],
  ["user:0001", "5f074528f144d74b"],
  ["page:/docs/section-1", "4d7d36cec9e13351"],
  ["0123456789abcdef0123456789abcdef", "642a94958e71e6c5"],
  [
    "The quick brown fox jumps over the lazy dog, twice over.",
    "fb9f56ced8ad4fc4",
  ],
  ["k".repeat(100), "bf74f9bfd1d88091"],
  ["héllo wörld ✓", "34d9919c86f55ac4"],
  ["node-1\x00", "8285c68822bec59a"],
  ["node-1\x3f", "fb53ab7a1edda98a"],
];

describe("xxhash64", () => {
  it.each(vectors)("hashes %j", (input, expected) => {
    expect(xxhash64(input).toString(16).padStart(16, "0")).toBe(expected);
  });
});
