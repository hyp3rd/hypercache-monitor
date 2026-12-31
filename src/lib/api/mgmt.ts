import { withBasePath } from "@/lib/url/base-path";
import { z } from "zod";
import { readApiError } from "./errors";

// Schemas for the cache's management listener, which has no OpenAPI
// document. They follow `management_http.go` in the cache repository.
//
// Reading is tolerant where the cache may grow: a member state this
// version does not know is shown as "unknown" instead of failing the page.

export const MEMBER_STATES = ["alive", "suspect", "dead", "left"] as const;
export type MemberState = (typeof MEMBER_STATES)[number] | "unknown";

const memberStateSchema = z
  .enum(MEMBER_STATES)
  .or(z.string().transform((): MemberState => "unknown"));

// The cache serializes this struct without JSON tags, hence the Go names.
const memberSchema = z
  .object({
    ID: z.string(),
    Address: z.string(),
    State: memberStateSchema,
    Incarnation: z.number().int(),
  })
  .transform((m) => ({
    id: m.ID,
    address: m.Address,
    state: m.State,
    incarnation: m.Incarnation,
  }));
export type Member = z.infer<typeof memberSchema>;

const byNodeId = new Intl.Collator("en", { numeric: true }).compare;

/** Orders node IDs so that node-2 comes before node-10. */
export function compareNodeIds(a: string, b: string): number {
  return byNodeId(a, b);
}

// The cache lists members in map order, which changes between calls.
export const clusterMembersSchema = z
  .object({
    replication: z.number().int(),
    virtualNodes: z.number().int(),
    members: z.array(memberSchema),
  })
  .transform((c) => ({
    ...c,
    members: c.members.toSorted((a, b) => compareNodeIds(a.id, b.id)),
  }));
export type ClusterMembers = z.infer<typeof clusterMembersSchema>;

// A vnode is written as 16 hex digits, a colon, and the node ID. The ID
// may itself hold colons (host:port), so only the first one separates.
const VNODE = /^([0-9a-f]{1,16}):(.+)$/i;

export const vnodeSchema = z.string().transform((s, ctx) => {
  const match = VNODE.exec(s);
  if (match === null) {
    ctx.addIssue({ code: "custom", message: `not a vnode: ${s}` });
    return z.NEVER;
  }
  return { hash: match[1]!, ownerId: match[2]! };
});
export type Vnode = z.infer<typeof vnodeSchema>;

export const clusterRingSchema = z.object({
  count: z.number().int(),
  vnodes: z.array(vnodeSchema),
});
export type ClusterRing = z.infer<typeof clusterRingSchema>;

const counter = z.number().int().nonnegative();

// Empty when the cache's backend is not distributed.
export const heartbeatSchema = z.looseObject({
  heartbeatSuccess: counter.optional(),
  heartbeatFailure: counter.optional(),
  nodesRemoved: counter.optional(),
  readPrimaryPromote: counter.optional(),
});
export type Heartbeat = z.infer<typeof heartbeatSchema>;

export const ownersSchema = z.object({
  key: z.string(),
  owners: z.array(z.string()),
});

/** Path of a management route behind this app's proxy. */
export function mgmtPath(clusterId: string, path: string): string {
  const trimmed = path.startsWith("/") ? path.slice(1) : path;
  return withBasePath(
    `/api/clusters/${encodeURIComponent(clusterId)}/mgmt/${trimmed}`,
  );
}

export async function fetchMgmt<T>(
  clusterId: string,
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(mgmtPath(clusterId, path), {
    ...init,
    headers: { ...init?.headers, accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) throw await readApiError(response);

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error(
      `The cache's answer for ${path} is not in the expected format: ${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

export function fetchMembers(clusterId: string): Promise<ClusterMembers> {
  return fetchMgmt(clusterId, "cluster/members", clusterMembersSchema);
}

export function fetchRing(clusterId: string): Promise<ClusterRing> {
  return fetchMgmt(clusterId, "cluster/ring", clusterRingSchema);
}

export function fetchHeartbeat(clusterId: string): Promise<Heartbeat> {
  return fetchMgmt(clusterId, "cluster/heartbeat", heartbeatSchema);
}
