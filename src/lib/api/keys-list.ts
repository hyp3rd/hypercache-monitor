import { z } from "zod";
import { readApiError } from "./errors";
import { apiPath } from "./keys";

// `GET /v1/cache/keys`: the keys of the whole cluster, sorted, one page at
// a time.

export const listKeysResponseSchema = z
  .object({
    keys: z.array(z.string()),
    // Empty on the last page.
    next_cursor: z.string(),
    total_matched: z.number().int().nonnegative(),
    node: z.string(),
    // Members that did not answer; their keys may be missing from the page.
    partial_nodes: z.array(z.string()).default([]),
  })
  .transform((raw) => ({
    keys: raw.keys,
    nextCursor: raw.next_cursor,
    totalMatched: raw.total_matched,
    node: raw.node,
    partialNodes: raw.partial_nodes,
  }));
export type ListKeysResponse = z.infer<typeof listKeysResponseSchema>;

export interface FetchKeyListParams {
  /**
   * A prefix, or a glob when it contains `*`, `?` or `[`. Empty lists
   * every key.
   */
  q?: string;
  /** `nextCursor` of the previous page. */
  cursor?: string;
  /** Page size; the cache defaults to 100 and allows at most 500. */
  limit?: number;
}

export async function fetchKeyList(
  clusterId: string,
  params: FetchKeyListParams = {},
  init?: RequestInit,
): Promise<ListKeysResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.cursor) search.set("cursor", params.cursor);
  if (params.limit !== undefined) search.set("limit", String(params.limit));

  const base = apiPath(clusterId, "v1", "cache", "keys");
  const query = search.toString();

  const response = await fetch(query === "" ? base : `${base}?${query}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: { accept: "application/json" },
  });

  if (!response.ok) throw await readApiError(response);

  return listKeysResponseSchema.parse(await response.json());
}
