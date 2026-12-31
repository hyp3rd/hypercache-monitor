import { parseCsv, serializeCsv } from "@/lib/csv/csv";
import { describe, expect, it } from "vitest";
import { extractKeys, toExportRows, toPutItems } from "./rows";

describe("extractKeys", () => {
  it("takes one key per line and skips blank lines and comments", () => {
    expect(extractKeys("a\n\n  b  \r\n# not a key\nc")).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("keeps a key once", () => {
    expect(extractKeys("a\nb\na")).toEqual(["a", "b"]);
  });
});

describe("toPutItems", () => {
  it("builds an item from key and value", () => {
    expect(toPutItems([{ key: "k", value: "v" }])).toEqual([
      { key: "k", value: "v" },
    ]);
  });

  it("reads the optional columns", () => {
    expect(
      toPutItems([
        { key: "k", value: "aGk=", ttl_ms: "60000", value_encoding: "base64" },
        { key: "j", value: "plain", ttl_ms: "", value_encoding: "" },
      ]),
    ).toEqual([
      { key: "k", value: "aGk=", ttl_ms: 60000, value_encoding: "base64" },
      { key: "j", value: "plain" },
    ]);
  });

  it("names the line of a row that cannot be used", () => {
    expect(() => toPutItems([])).toThrow(/no rows/i);
    expect(() => toPutItems([{ name: "k", value: "v" }])).toThrow(
      /key.*value/i,
    );
    expect(() =>
      toPutItems([
        { key: "a", value: "1" },
        { key: "", value: "2" },
      ]),
    ).toThrow(/line 3/i);
    expect(() =>
      toPutItems([{ key: "a", value: "1", ttl_ms: "soon" }]),
    ).toThrow(/line 2.*ttl_ms/i);
    expect(() =>
      toPutItems([{ key: "a", value: "1", value_encoding: "hex" }]),
    ).toThrow(/line 2.*value_encoding/i);
  });
});

describe("toExportRows", () => {
  const results = [
    {
      key: "text",
      found: true,
      value: btoa("hello, world"),
      value_encoding: "base64",
      ttl_ms: 60000,
      version: 7,
      owners: ["node-1", "node-2"],
    },
    { key: "binary", found: true, value: "/wD+", value_encoding: "base64" },
    { key: "missing", found: false },
  ];

  it("writes text as text and binary as base64", () => {
    expect(toExportRows(results)).toEqual([
      {
        key: "text",
        found: true,
        value: "hello, world",
        value_encoding: "",
        ttl_ms: 60000,
        version: 7,
        owners: "node-1|node-2",
      },
      {
        key: "binary",
        found: true,
        value: "/wD+",
        value_encoding: "base64",
        ttl_ms: "",
        version: "",
        owners: "",
      },
      {
        key: "missing",
        found: false,
        value: "",
        value_encoding: "",
        ttl_ms: "",
        version: "",
        owners: "",
      },
    ]);
  });

  it("produces a file that writes the same values back, leaving out the misses", () => {
    const csv = serializeCsv(toExportRows(results));
    expect(toPutItems(parseCsv(csv))).toEqual([
      { key: "text", value: "hello, world", ttl_ms: 60000 },
      { key: "binary", value: "/wD+", value_encoding: "base64" },
    ]);
  });
});

describe("toPutItems on rows that say they were not found", () => {
  it("skips them", () => {
    expect(
      toPutItems([
        { key: "a", value: "1", found: "true" },
        { key: "b", value: "", found: "false" },
      ]),
    ).toEqual([{ key: "a", value: "1" }]);
  });

  it("still refuses a file that leaves nothing to write", () => {
    expect(() => toPutItems([{ key: "b", value: "", found: "false" }])).toThrow(
      /nothing to write/i,
    );
  });
});
