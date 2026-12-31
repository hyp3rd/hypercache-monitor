import { z } from "zod";
import { readApiError } from "./errors";
import { apiPath } from "./keys";

// The client API's batch routes. A batch answers 200 with one result per
// item; an item that failed carries its own `error` and `code`, so a batch
// is rarely all-or-nothing.

export interface BatchPutItem {
  key: string;
  value: string;
  /** Set for binary values; otherwise `value` is taken as UTF-8 text. */
  value_encoding?: "base64";
  /** Zero or absent stores without expiry. */
  ttl_ms?: number;
}

export const batchGetResultSchema = z.looseObject({
  key: z.string(),
  found: z.boolean(),
  value: z.string().optional(),
  value_encoding: z.string().optional(),
  ttl_ms: z.number().int().nonnegative().optional(),
  expires_at: z.string().optional(),
  version: z.number().int().nonnegative().optional(),
  origin: z.string().optional(),
  last_updated: z.string().optional(),
  owners: z.array(z.string()).optional(),
});
export type BatchGetResult = z.infer<typeof batchGetResultSchema>;

export const batchGetResponseSchema = z.object({
  results: z.array(batchGetResultSchema),
  node: z.string(),
});
export type BatchGetResponse = z.infer<typeof batchGetResponseSchema>;

export const batchPutResultSchema = z.looseObject({
  key: z.string(),
  stored: z.boolean(),
  bytes: z.number().int().nonnegative().optional(),
  owners: z.array(z.string()).optional(),
  error: z.string().optional(),
  code: z.string().optional(),
});
export type BatchPutResult = z.infer<typeof batchPutResultSchema>;

export const batchPutResponseSchema = z.object({
  results: z.array(batchPutResultSchema),
  node: z.string(),
});
export type BatchPutResponse = z.infer<typeof batchPutResponseSchema>;

export const batchDeleteResultSchema = z.looseObject({
  key: z.string(),
  deleted: z.boolean(),
  owners: z.array(z.string()).optional(),
  error: z.string().optional(),
  code: z.string().optional(),
});
export type BatchDeleteResult = z.infer<typeof batchDeleteResultSchema>;

export const batchDeleteResponseSchema = z.object({
  results: z.array(batchDeleteResultSchema),
  node: z.string(),
});
export type BatchDeleteResponse = z.infer<typeof batchDeleteResponseSchema>;

/** The cache refuses a batch of more than this many items. */
export const MAX_BATCH_ITEMS = 10_000;

export function batchGet(
  clusterId: string,
  keys: string[],
): Promise<BatchGetResponse> {
  return postBatch(clusterId, "get", { keys }, batchGetResponseSchema);
}

export function batchPut(
  clusterId: string,
  items: BatchPutItem[],
): Promise<BatchPutResponse> {
  return postBatch(clusterId, "put", { items }, batchPutResponseSchema);
}

export function batchDelete(
  clusterId: string,
  keys: string[],
): Promise<BatchDeleteResponse> {
  return postBatch(clusterId, "delete", { keys }, batchDeleteResponseSchema);
}

async function postBatch<T>(
  clusterId: string,
  op: "get" | "put" | "delete",
  body: unknown,
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await fetch(apiPath(clusterId, "v1", "cache", "batch", op), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    body: JSON.stringify(body),
  });

  if (!response.ok) throw await readApiError(response);

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error(
      `The cache's answer for batch ${op} is not in the expected format: ${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}
