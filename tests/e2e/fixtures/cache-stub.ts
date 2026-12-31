import type { Server } from "node:http";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

// A stand-in for one HyperCache node: the client API on one port and the
// management listener on another. Its answers follow what a real cluster
// sends, down to the things that are easy to get wrong: members in no
// particular order, plain-text management errors, opaque list cursors.
//
// The stub runs in Playwright's main process and the specs in workers, so
// a spec changes the stub's state over HTTP, through the `/__stub/` routes.

export const STUB_VALID_TOKEN = "valid-stub-token";
/** A token whose only scope is read. */
export const STUB_READ_TOKEN = "read-only-stub-token";

export const STUB_API_PORT = 3401;
export const STUB_MGMT_PORT = 3402;
export const STUB_API_PORT_B = 3403;
export const STUB_MGMT_PORT_B = 3404;

export const STUB_API_URL = `http://127.0.0.1:${STUB_API_PORT}`;
export const STUB_MGMT_URL = `http://127.0.0.1:${STUB_MGMT_PORT}`;
export const STUB_API_URL_B = `http://127.0.0.1:${STUB_API_PORT_B}`;
export const STUB_MGMT_URL_B = `http://127.0.0.1:${STUB_MGMT_PORT_B}`;

export const STUB_IDENTITY_A = "stub-A";
export const STUB_IDENTITY_B = "stub-B";

export interface StubMember {
  ID: string;
  Address: string;
  State: string;
  Incarnation: number;
}

export interface StubHandle {
  apiUrl: string;
  mgmtUrl: string;
  identity: string;
  close: () => Promise<void>;
}

interface StubOptions {
  apiPort: number;
  mgmtPort: number;
  apiUrl: string;
  mgmtUrl: string;
  identity: string;
}

interface StoredItem {
  bytes: Buffer;
  expiresAt?: number;
  version: number;
  lastUpdated: string;
}

interface StubState {
  identity: string;
  items: Map<string, StoredItem>;
  members: StubMember[];
  /** Metrics left out of `/dist/metrics`, as an older cache would. */
  omitMetrics: string[];
  metricsCalls: number;
  /** The management operations received, in order. */
  controlCalls: string[];
  eventStreams: Set<ServerResponse>;
  nextVersion: number;
}

const NODE_IDS = ["node-1", "node-2", "node-3", "node-4", "node-5"] as const;
const REPLICATION = 3;
const VNODES_PER_NODE = 8;

// The cache lists members in map order; this order is as good as any
// other, as long as it is not sorted.
export const DEFAULT_MEMBERS: StubMember[] = [
  "node-5",
  "node-1",
  "node-3",
  "node-2",
  "node-4",
].map((id) => ({
  ID: id,
  Address: `hypercache-${id.slice(-1)}:7946`,
  State: "alive",
  Incarnation: 1,
}));

// Forty vnodes spread evenly, the nodes taking turns. Every node is then
// primary for a fifth of the hash space and holds three fifths of it.
const RING_VNODES: string[] = (() => {
  const total = NODE_IDS.length * VNODES_PER_NODE;
  const step = (1n << 64n) / BigInt(total);
  return Array.from({ length: total }, (_, k) => {
    const hash = (BigInt(k + 1) * step - 1n).toString(16).padStart(16, "0");
    return `${hash}:${NODE_IDS[k % NODE_IDS.length]}`;
  });
})();

const OWNERS = ["node-1", "node-2", "node-3"];

export async function startCacheStub(
  opts?: Partial<StubOptions>,
): Promise<StubHandle> {
  const resolved: StubOptions = {
    apiPort: opts?.apiPort ?? STUB_API_PORT,
    mgmtPort: opts?.mgmtPort ?? STUB_MGMT_PORT,
    apiUrl: opts?.apiUrl ?? STUB_API_URL,
    mgmtUrl: opts?.mgmtUrl ?? STUB_MGMT_URL,
    identity: opts?.identity ?? STUB_IDENTITY_A,
  };

  const state = freshState(resolved.identity);
  const handler = (req: IncomingMessage, res: ServerResponse) => {
    handle(req, res, state).catch((err: unknown) => {
      console.error("[cache-stub] handler error:", err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  };

  const apiServer = createServer(handler);
  const mgmtServer = createServer(handler);
  await Promise.all([
    listen(apiServer, resolved.apiPort),
    listen(mgmtServer, resolved.mgmtPort),
  ]);

  return {
    apiUrl: resolved.apiUrl,
    mgmtUrl: resolved.mgmtUrl,
    identity: resolved.identity,
    close: async () => {
      // An open event stream would keep its server from closing.
      for (const stream of state.eventStreams) stream.end();
      await Promise.all([closeServer(apiServer), closeServer(mgmtServer)]);
    },
  };
}

function freshState(identity: string): StubState {
  return {
    identity,
    items: new Map(),
    members: structuredClone(DEFAULT_MEMBERS),
    omitMetrics: [],
    metricsCalls: 0,
    controlCalls: [],
    eventStreams: new Set(),
    nextVersion: 1_798_720_000_000_000,
  };
}

function resetState(state: StubState): void {
  state.items.clear();
  state.members = structuredClone(DEFAULT_MEMBERS);
  state.omitMetrics = [];
  state.metricsCalls = 0;
  state.controlCalls = [];
  broadcastMembers(state);
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function plain(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(body);
}

function apiError(
  res: ServerResponse,
  status: number,
  code: string,
  error: string,
): void {
  json(res, status, { error, code });
}

/** Whether a path belongs to the client API rather than to management. */
function isClientApi(pathname: string): boolean {
  return pathname.startsWith("/v1/");
}

function scopesOf(req: IncomingMessage): string[] | null {
  const auth = req.headers["authorization"];
  if (auth === `Bearer ${STUB_VALID_TOKEN}`) return ["read", "write", "admin"];
  if (auth === `Bearer ${STUB_READ_TOKEN}`) return ["read"];
  return null;
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const path = url.pathname;
  const method = req.method ?? "GET";

  if (path.startsWith("/__stub/")) {
    await handleControl(req, res, state, path);
    return;
  }

  // The real cache serves its API description without a token.
  if (path === "/v1/openapi.yaml") {
    res.writeHead(200, { "content-type": "application/yaml" });
    res.end(OPENAPI_YAML);
    return;
  }

  const scopes = scopesOf(req);
  if (scopes === null) {
    if (isClientApi(path)) {
      apiError(res, 401, "UNAUTHORIZED", "invalid token");
    } else {
      res.setHeader("www-authenticate", "Bearer");
      plain(res, 401, "Unauthorized");
    }
    return;
  }

  if (isClientApi(path)) {
    await handleClientApi(req, res, state, url, scopes);
    return;
  }

  if (method === "POST") {
    if (!scopes.includes("admin")) {
      plain(res, 403, "Forbidden");
      return;
    }
    if (path === "/evict" || path === "/trigger-expiration") {
      state.controlCalls.push(path.slice(1));
      res.writeHead(202);
      res.end();
      return;
    }
    if (path === "/clear") {
      state.controlCalls.push("clear");
      state.items.clear();
      res.writeHead(200);
      res.end();
      return;
    }
  }

  if (method === "GET") {
    switch (path) {
      case "/cluster/members":
        json(res, 200, membersAnswer(state));
        return;
      case "/cluster/ring":
        json(res, 200, { count: RING_VNODES.length, vnodes: RING_VNODES });
        return;
      case "/cluster/heartbeat":
        json(res, 200, heartbeatAnswer(state.metricsCalls));
        return;
      case "/cluster/events":
        openEventStream(req, res, state);
        return;
      case "/config":
        json(res, 200, {
          allocation: 0,
          capacity: 100_000,
          evictionAlgorithm: "lfu",
          evictionInterval: "10m0s",
          expirationInterval: "30m0s",
          maxCacheSize: 0,
          replication: REPLICATION,
          virtualNodesPerNode: VNODES_PER_NODE,
        });
        return;
      case "/stats":
        json(res, 200, STATS);
        return;
      case "/dist/metrics":
        json(res, 200, distMetrics(state));
        return;
      case "/dist/owners":
        json(res, 200, { key: url.searchParams.get("key"), owners: OWNERS });
        return;
    }
  }

  plain(res, 404, "Not Found");
}

async function handleClientApi(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
  url: URL,
  scopes: string[],
): Promise<void> {
  const path = url.pathname;
  const method = req.method ?? "GET";
  const reads = method === "GET" || method === "HEAD";

  if (path === "/v1/me" && method === "GET") {
    const reader = !scopes.includes("write");
    json(res, 200, {
      id: reader ? `${state.identity}-reader` : state.identity,
      scopes,
      capabilities: scopes.map((scope) => `cache.${scope}`),
    });
    return;
  }

  // The batch read is a POST that needs only the read scope.
  if (path === "/v1/cache/batch/get" && method === "POST") {
    await batchGet(req, res, state);
    return;
  }

  if (!reads && !scopes.includes("write")) {
    apiError(res, 403, "FORBIDDEN", "insufficient scope");
    return;
  }

  if (path === "/v1/cache/batch/put" && method === "POST") {
    await batchPut(req, res, state);
    return;
  }
  if (path === "/v1/cache/batch/delete" && method === "POST") {
    await batchDelete(req, res, state);
    return;
  }
  if (path === "/v1/cache/keys" && method === "GET") {
    listKeys(res, state, url);
    return;
  }

  const ownersMatch = /^\/v1\/owners\/(.+)$/.exec(path);
  if (ownersMatch) {
    json(res, 200, {
      key: decodeURIComponent(ownersMatch[1]!),
      owners: OWNERS,
      node: "node-1",
    });
    return;
  }

  const itemMatch = /^\/v1\/cache\/(.+)$/.exec(path);
  if (itemMatch) {
    let key: string;
    try {
      key = decodeURIComponent(itemMatch[1]!);
    } catch {
      apiError(res, 400, "BAD_REQUEST", "invalid key in path");
      return;
    }
    // A slash that was not escaped means the caller addressed some other
    // route; the real router answers the same way.
    if (itemMatch[1]!.includes("/")) {
      apiError(res, 404, "NO_ROUTE", "Not Found");
      return;
    }
    await handleItem(req, res, state, key, url);
    return;
  }

  apiError(res, 404, "NO_ROUTE", "Not Found");
}

function envelope(key: string, item: StoredItem) {
  return {
    key,
    value: item.bytes.toString("base64"),
    value_encoding: "base64",
    ...(item.expiresAt !== undefined
      ? {
          ttl_ms: Math.max(0, item.expiresAt - Date.now()),
          expires_at: new Date(item.expiresAt).toISOString(),
        }
      : {}),
    version: item.version,
    origin: "node-1",
    last_updated: item.lastUpdated,
  };
}

function store(
  state: StubState,
  key: string,
  bytes: Buffer,
  ttlMs: number | undefined,
): void {
  state.items.set(key, {
    bytes,
    ...(ttlMs !== undefined && ttlMs > 0
      ? { expiresAt: Date.now() + ttlMs }
      : {}),
    version: state.nextVersion++,
    lastUpdated: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  });
}

async function handleItem(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
  key: string,
  url: URL,
): Promise<void> {
  switch (req.method) {
    case "GET": {
      const item = state.items.get(key);
      if (item === undefined) {
        apiError(res, 404, "NOT_FOUND", "key not found");
        return;
      }
      json(res, 200, {
        ...envelope(key, item),
        node: "node-1",
        owners: OWNERS,
      });
      return;
    }
    case "HEAD": {
      const item = state.items.get(key);
      res.writeHead(
        item === undefined ? 404 : 200,
        item === undefined
          ? {}
          : {
              "x-cache-version": String(item.version),
              "x-cache-origin": "node-1",
              "x-cache-owners": OWNERS.join(","),
              "x-cache-node": "node-1",
            },
      );
      res.end();
      return;
    }
    case "PUT": {
      const ttl = url.searchParams.get("ttl");
      const ttlMs = ttl === null ? undefined : goDurationMs(ttl);
      if (ttl !== null && ttlMs === undefined) {
        apiError(
          res,
          400,
          "BAD_REQUEST",
          `invalid ttl: time: invalid duration "${ttl}"`,
        );
        return;
      }
      const body = await readBody(req);
      store(state, key, body, ttlMs);
      json(res, 200, {
        key,
        stored: true,
        ...(ttlMs !== undefined ? { ttl_ms: ttlMs } : {}),
        bytes: body.length,
        node: "node-1",
        owners: OWNERS,
      });
      return;
    }
    case "DELETE":
      state.items.delete(key);
      json(res, 200, { key, deleted: true, node: "node-1", owners: OWNERS });
      return;
    default:
      apiError(res, 405, "BAD_REQUEST", "method not allowed");
  }
}

function listKeys(res: ServerResponse, state: StubState, url: URL): void {
  const pattern = url.searchParams.get("q") ?? "";
  const limit = Number(url.searchParams.get("limit") ?? "100");
  const cursor = url.searchParams.get("cursor") ?? "";

  const matches = keyMatcher(pattern);
  if (matches === null) {
    apiError(
      res,
      400,
      "BAD_REQUEST",
      "list-keys: invalid glob pattern: syntax error in pattern",
    );
    return;
  }

  let after: string | null = null;
  if (cursor !== "") {
    if (!cursor.startsWith("k.")) {
      apiError(res, 400, "BAD_REQUEST", "list-keys: invalid cursor");
      return;
    }
    after = Buffer.from(cursor.slice(2), "base64url").toString("utf-8");
  }

  const all = [...state.items.keys()].filter(matches).sort();
  const rest = after === null ? all : all.filter((key) => key > after);
  const page = rest.slice(0, limit);
  const last = page[page.length - 1];

  json(res, 200, {
    keys: page,
    next_cursor:
      rest.length > page.length && last !== undefined
        ? `k.${Buffer.from(last, "utf-8").toString("base64url")}`
        : "",
    total_matched: all.length,
    node: "node-1",
  });
}

/** A prefix match, or a glob when the pattern has `*`, `?` or `[`. */
function keyMatcher(pattern: string): ((key: string) => boolean) | null {
  if (pattern === "") return () => true;
  if (!/[*?[]/.test(pattern)) return (key) => key.startsWith(pattern);
  if (
    (pattern.match(/\[/g) ?? []).length !== (pattern.match(/]/g) ?? []).length
  ) {
    return null;
  }
  const source = pattern
    .replace(/[.+^${}()|\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  const re = new RegExp(`^${source}$`);
  return (key) => re.test(key);
}

async function batchGet(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
): Promise<void> {
  const body = parseJson(await readBody(req)) as { keys?: unknown } | null;
  if (body === null || !Array.isArray(body.keys)) {
    apiError(res, 400, "BAD_REQUEST", "invalid JSON: keys[] required");
    return;
  }
  json(res, 200, {
    results: (body.keys as string[]).map((key) => {
      const item = state.items.get(key);
      return item === undefined
        ? { key, found: false }
        : { ...envelope(key, item), found: true, owners: OWNERS };
    }),
    node: "node-1",
  });
}

async function batchPut(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
): Promise<void> {
  const body = parseJson(await readBody(req)) as { items?: unknown } | null;
  if (body === null || !Array.isArray(body.items)) {
    apiError(res, 400, "BAD_REQUEST", "invalid JSON: items[] required");
    return;
  }
  type Item = {
    key?: string;
    value?: string;
    value_encoding?: string;
    ttl_ms?: number;
  };
  json(res, 200, {
    results: (body.items as Item[]).map((item) => {
      if (!item.key) {
        return {
          key: item.key ?? "",
          stored: false,
          error: "missing key",
          code: "BAD_REQUEST",
        };
      }
      const bytes = Buffer.from(
        item.value ?? "",
        item.value_encoding === "base64" ? "base64" : "utf-8",
      );
      store(state, item.key, bytes, item.ttl_ms);
      return {
        key: item.key,
        stored: true,
        bytes: bytes.length,
        owners: OWNERS,
      };
    }),
    node: "node-1",
  });
}

async function batchDelete(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
): Promise<void> {
  const body = parseJson(await readBody(req)) as { keys?: unknown } | null;
  if (body === null || !Array.isArray(body.keys)) {
    apiError(res, 400, "BAD_REQUEST", "invalid JSON: keys[] required");
    return;
  }
  json(res, 200, {
    results: (body.keys as string[]).map((key) => {
      if (key === "") {
        return {
          key,
          deleted: false,
          error: "missing key",
          code: "BAD_REQUEST",
        };
      }
      // Like the cache, deleting a key that is not there counts as done.
      state.items.delete(key);
      return { key, deleted: true, owners: OWNERS };
    }),
    node: "node-1",
  });
}

function membersAnswer(state: StubState) {
  return {
    members: state.members,
    replication: REPLICATION,
    virtualNodes: VNODES_PER_NODE,
  };
}

function heartbeatAnswer(n: number) {
  return {
    heartbeatFailure: 0,
    heartbeatSuccess: 1600 + 20 * n,
    nodesRemoved: 0,
    readPrimaryPromote: 0,
  };
}

function openEventStream(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
): void {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  res.write("retry: 5000\n\n");
  res.write(
    `event: members\ndata: ${JSON.stringify(membersAnswer(state))}\n\n`,
  );

  let beats = 0;
  const tick = setInterval(() => {
    beats += 1;
    res.write(
      `event: heartbeat\ndata: ${JSON.stringify(heartbeatAnswer(beats))}\n\n`,
    );
  }, 1000);

  state.eventStreams.add(res);
  req.on("close", () => {
    clearInterval(tick);
    state.eventStreams.delete(res);
    res.end();
  });
}

function broadcastMembers(state: StubState): void {
  const frame = `event: members\ndata: ${JSON.stringify(membersAnswer(state))}\n\n`;
  for (const stream of state.eventStreams) stream.write(frame);
}

// One node's `/dist/metrics`, as a five-node cluster under light load
// answers it. A few totals grow from call to call so that rates are not
// all zero; the failure counters stay at zero.
function distMetrics(state: StubState): Record<string, number | string> {
  const n = state.metricsCalls++;
  const all: Record<string, number | string> = {
    ForwardGet: 120 + 30 * n,
    ForwardSet: 484 + 60 * n,
    ForwardRemove: 3,
    ReplicaFanoutSet: 1430 + 180 * n,
    ReplicaFanoutRemove: 8,
    ReadRepair: 0,
    ReadRepairBatched: 0,
    ReadRepairCoalesced: 0,
    ReplicaGetMiss: 0,
    HeartbeatSuccess: 1624 + 20 * n,
    HeartbeatFailure: 0,
    IndirectProbeSuccess: 0,
    IndirectProbeFailure: 0,
    IndirectProbeRefuted: 0,
    Drains: 0,
    NodesSuspect: 0,
    NodesDead: 0,
    NodesRemoved: 0,
    VersionConflicts: 0,
    VersionTieBreaks: 0,
    ReadPrimaryPromote: 0,
    HintedQueued: 0,
    HintedReplayed: 0,
    HintedExpired: 0,
    HintedDropped: 0,
    HintedGlobalDropped: 0,
    HintedBytes: 0,
    MigrationHintQueued: 0,
    MigrationHintReplayed: 0,
    MigrationHintExpired: 0,
    MigrationHintDropped: 0,
    MigrationHintLastAgeNanos: 0,
    MerkleSyncs: 54 + 4 * n,
    MerkleKeysPulled: 0,
    MerkleBuildNanos: 209_500,
    MerkleDiffNanos: 209,
    MerkleFetchNanos: 934_584,
    AutoSyncLoops: 13 + n,
    LastAutoSyncNanos: 5_808_333,
    LastAutoSyncError: "",
    AutoSyncCleanTicks: 0,
    AutoSyncBackoffFactor: 0,
    ChaosDrops: 0,
    ChaosLatencies: 0,
    TombstonesActive: 0,
    TombstonesPurged: 4,
    Evictions: 0,
    EvictionsFromPeers: 0,
    WriteQuorumFailures: 0,
    RefusedClusterTooSmall: 0,
    WriteAcks: 1812 + 240 * n,
    WriteAttempts: 604 + 80 * n,
    WriteForwardPromotion: 0,
    WriteApplyRefused: 0,
    RebalancedKeys: 0,
    RebalanceBatches: 0,
    RebalanceThrottle: 0,
    RebalanceLastNanos: 127_583,
    RebalanceScans: 6,
    RebalancedReplicaDiff: 0,
    RebalanceReplicaDiffThrottle: 0,
    RebalancedPrimary: 0,
    MembershipVersion: 9,
    MembersAlive: state.members.filter((m) => m.State === "alive").length,
    MembersSuspect: state.members.filter((m) => m.State === "suspect").length,
    MembersDead: state.members.filter((m) => m.State === "dead").length,
    MembersLeft: state.members.filter((m) => m.State === "left").length,
  };
  for (const name of state.omitMetrics) delete all[name];
  return all;
}

const STATS = {
  expiration_loop_count: stat("counter", 1),
  expiration_loop_duration: { ...stat("timing", 255_750), Values: [255_750] },
  expired_item_count: stat("gauge", 27),
  item_count: stat("gauge", 185),
  item_expired_count: stat("counter", 27),
};

function stat(kind: string, value: number) {
  return {
    Kind: kind,
    Value: value,
    Mean: value,
    Median: kind === "timing" ? value : 0,
    Min: value,
    Max: value,
    Count: 1,
    Sum: value,
    Variance: 0,
  };
}

// What a spec may change: `POST /__stub/reset`, `/__stub/members`,
// `/__stub/metrics` and `/__stub/keys`, and `GET /__stub/calls`.
async function handleControl(
  req: IncomingMessage,
  res: ServerResponse,
  state: StubState,
  path: string,
): Promise<void> {
  if (req.method === "GET" && path === "/__stub/calls") {
    json(res, 200, { calls: state.controlCalls });
    return;
  }
  if (req.method !== "POST") {
    plain(res, 405, "Method Not Allowed");
    return;
  }

  const body = parseJson(await readBody(req));
  switch (path) {
    case "/__stub/reset":
      resetState(state);
      break;
    case "/__stub/members":
      state.members = (body as { members: StubMember[] }).members;
      broadcastMembers(state);
      break;
    case "/__stub/metrics":
      state.omitMetrics = (body as { omit: string[] }).omit;
      break;
    case "/__stub/keys":
      for (const item of (
        body as { items: Array<{ key: string; value: string; ttlMs?: number }> }
      ).items) {
        store(state, item.key, Buffer.from(item.value, "utf-8"), item.ttlMs);
      }
      break;
    default:
      plain(res, 404, "Not Found");
      return;
  }
  res.writeHead(204);
  res.end();
}

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf-8"));
  } catch {
    return null;
  }
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const UNIT_MS: Record<string, number> = {
  ns: 1e-6,
  us: 1e-3,
  µs: 1e-3,
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
};

/** A Go duration such as `2h30m` in milliseconds, or undefined if it is not one. */
function goDurationMs(text: string): number | undefined {
  if (!/^(\d+(\.\d+)?(ns|us|µs|ms|s|m|h))+$/.test(text)) return undefined;
  let total = 0;
  for (const [, amount, , unit] of text.matchAll(
    /(\d+(\.\d+)?)(ns|us|µs|ms|s|m|h)/g,
  )) {
    total += Number(amount) * UNIT_MS[unit!]!;
  }
  return total;
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
    // Keep-alive connections from the app would otherwise hold it open.
    server.closeAllConnections();
  });
}

const OPENAPI_YAML = `openapi: 3.1.0
info:
  title: HyperCache HTTP API
  version: 0.0.0-stub
  summary: Client REST API of the stub.
  description: |
    A cut of the cache's API description,
    enough to draw the reference screen.

    This second paragraph is not shown.
tags:
  - name: cache
    description: Single-key operations.
  - name: meta
    description: Probes.
paths:
  /healthz:
    get:
      operationId: getHealthz
      tags: [meta]
      summary: Liveness probe.
      responses:
        "200":
          description: Alive.
  /v1/cache/{key}:
    parameters:
      - $ref: "#/components/parameters/PathKey"
    get:
      operationId: getCacheItem
      tags: [cache]
      summary: Retrieve a value.
      responses:
        "200":
          description: The item.
        "404":
          $ref: "#/components/responses/NotFound"
    put:
      operationId: putCacheItem
      tags: [cache]
      summary: Store a value.
      description: Body is the raw value.
      parameters:
        - name: ttl
          in: query
          description: Time to live as a Go duration.
          schema:
            type: string
      requestBody:
        required: true
        description: Raw value bytes.
        content:
          application/octet-stream:
            schema:
              type: string
              format: binary
      responses:
        "200":
          description: Stored.
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/PutResponse"
              examples:
                stored:
                  value:
                    key: greeting
                    stored: true
                    bytes: 5
components:
  parameters:
    PathKey:
      name: key
      in: path
      required: true
      description: The cache key, percent-encoded.
      schema:
        type: string
  responses:
    NotFound:
      description: No such key.
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/ErrorResponse"
  schemas:
    PutResponse:
      type: object
      required: [key, stored, bytes]
      properties:
        key:
          type: string
          description: The key that was stored.
        stored:
          type: boolean
        bytes:
          type: integer
          description: Size of the stored value.
    ErrorResponse:
      type: object
      properties:
        error:
          type: string
        code:
          type: string
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: opaque-token
      description: Every request carries a bearer token.
`;
