import type { BatchGetResult, BatchPutItem } from "@/lib/api/bulk";
import { decodeBase64, decodeUtf8 } from "@/lib/value-decode";

/** One key per line. Blank lines, `#` comments and repeats are dropped. */
export function extractKeys(text: string): string[] {
  const keys = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  return [...new Set(keys)];
}

/**
 * Turns parsed CSV rows into items for a batch write. The columns are
 * `key` and `value`, and optionally `ttl_ms` and `value_encoding`
 * (`base64` for a binary value). Other columns are ignored, except that a
 * row whose `found` column says `false` is left out: that is a key a bulk
 * read did not find, and writing it would create it empty. A row that
 * cannot be used raises an error naming its line in the file, the header
 * being line 1.
 */
export function toPutItems(rows: Record<string, string>[]): BatchPutItem[] {
  const first = rows[0];
  if (first === undefined) {
    throw new Error("The file has no rows under its header.");
  }
  if (!("key" in first) || !("value" in first)) {
    throw new Error(
      `The header needs the columns key and value. It has: ${Object.keys(first).join(", ")}.`,
    );
  }

  const items = rows.flatMap((row, index) => {
    if (row["found"] === "false") return [];

    const line = index + 2;
    const key = row["key"] ?? "";
    if (key === "") throw new Error(`Line ${line}: the key is empty.`);

    const item: BatchPutItem = { key, value: row["value"] ?? "" };

    const ttl = row["ttl_ms"] ?? "";
    if (ttl !== "") {
      const ms = Number(ttl);
      if (!Number.isInteger(ms) || ms < 0) {
        throw new Error(
          `Line ${line}: ttl_ms must be a whole number of milliseconds, not "${ttl}".`,
        );
      }
      item.ttl_ms = ms;
    }

    const encoding = row["value_encoding"] ?? "";
    if (encoding !== "") {
      if (encoding !== "base64") {
        throw new Error(
          `Line ${line}: value_encoding can only be base64 or empty, not "${encoding}".`,
        );
      }
      item.value_encoding = "base64";
    }

    return [item];
  });

  if (items.length === 0) {
    throw new Error(
      "The file has nothing to write: every row is a key that was not found.",
    );
  }
  return items;
}

/**
 * The rows of a bulk read as a CSV download that the bulk write takes
 * back: text values as they are, binary values as base64 and marked so.
 */
export function toExportRows(
  results: readonly BatchGetResult[],
): Record<string, unknown>[] {
  return results.map((result) => {
    let value = "";
    let encoding = "";
    if (result.value !== undefined) {
      const text = decodeUtf8(decodeBase64(result.value));
      if (text === null) {
        value = result.value;
        encoding = "base64";
      } else {
        value = text;
      }
    }
    return {
      key: result.key,
      found: result.found,
      value,
      value_encoding: encoding,
      ttl_ms: result.ttl_ms ?? "",
      version: result.version ?? "",
      owners: result.owners?.join("|") ?? "",
    };
  });
}
