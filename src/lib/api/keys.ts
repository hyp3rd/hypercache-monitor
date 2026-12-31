import { withBasePath } from "@/lib/url/base-path";
import { z } from "zod";
import { readApiError } from "./errors";

// The client API's single-key routes. Shapes follow the cache's
// `cmd/hypercache-server/openapi.yaml`.

export const itemEnvelopeSchema = z.object({
  key: z.string(),
  value: z.string(),
  value_encoding: z.literal("base64"),
  ttl_ms: z.number().int().nonnegative().optional(),
  expires_at: z.string().optional(),
  version: z.number().int(),
  origin: z.string().optional(),
  last_updated: z.string().optional(),
  node: z.string(),
  owners: z.array(z.string()),
});
export type ItemEnvelope = z.infer<typeof itemEnvelopeSchema>;

export const putResponseSchema = z.object({
  key: z.string(),
  stored: z.boolean(),
  ttl_ms: z.number().int().nonnegative().optional(),
  bytes: z.number().int().nonnegative(),
  node: z.string(),
  owners: z.array(z.string()),
});
export type PutResponse = z.infer<typeof putResponseSchema>;

export const deleteResponseSchema = z.object({
  key: z.string(),
  deleted: z.boolean(),
  node: z.string(),
  owners: z.array(z.string()),
});
export type DeleteResponse = z.infer<typeof deleteResponseSchema>;

export const ownersResponseSchema = z.object({
  key: z.string(),
  owners: z.array(z.string()),
  node: z.string(),
});
export type OwnersResponse = z.infer<typeof ownersResponseSchema>;

/**
 * Path of a client API route behind this app's proxy. Every segment is
 * encoded on its own, so a key may hold any character.
 */
export function apiPath(clusterId: string, ...segments: string[]): string {
  const tail = segments.map(encodeURIComponent).join("/");
  return withBasePath(
    `/api/clusters/${encodeURIComponent(clusterId)}/api/${tail}`,
  );
}

const sameOrigin: RequestInit = {
  credentials: "same-origin",
  cache: "no-store",
};

/** Reads one item with its metadata, or null when the key does not exist. */
export async function fetchKey(
  clusterId: string,
  key: string,
  init?: RequestInit,
): Promise<ItemEnvelope | null> {
  const response = await fetch(apiPath(clusterId, "v1", "cache", key), {
    ...init,
    ...sameOrigin,
    headers: { accept: "application/json" },
  });

  if (response.status === 404) return null;
  if (!response.ok) throw await readApiError(response);

  return itemEnvelopeSchema.parse(await response.json());
}

/** Asks which nodes own a key, whether or not the key exists. */
export async function fetchOwners(
  clusterId: string,
  key: string,
  init?: RequestInit,
): Promise<OwnersResponse> {
  const response = await fetch(apiPath(clusterId, "v1", "owners", key), {
    ...init,
    ...sameOrigin,
    headers: { accept: "application/json" },
  });

  if (!response.ok) throw await readApiError(response);

  return ownersResponseSchema.parse(await response.json());
}

export interface PutKeyArgs {
  clusterId: string;
  key: string;
  body: string | Blob | ArrayBuffer;
  /** A Go duration such as `30s`, `5m` or `2h`. Empty stores without expiry. */
  ttl?: string;
  contentType?: string;
}

export async function putKey({
  clusterId,
  key,
  body,
  ttl,
  contentType,
}: PutKeyArgs): Promise<PutResponse> {
  const path = apiPath(clusterId, "v1", "cache", key);
  const query = ttl ? `?${new URLSearchParams({ ttl })}` : "";

  const response = await fetch(path + query, {
    ...sameOrigin,
    method: "PUT",
    headers: { "content-type": contentType ?? "application/octet-stream" },
    body,
  });

  if (!response.ok) throw await readApiError(response);

  return putResponseSchema.parse(await response.json());
}

export async function deleteKey(
  clusterId: string,
  key: string,
): Promise<DeleteResponse> {
  const response = await fetch(apiPath(clusterId, "v1", "cache", key), {
    ...sameOrigin,
    method: "DELETE",
  });

  if (!response.ok) throw await readApiError(response);

  return deleteResponseSchema.parse(await response.json());
}
