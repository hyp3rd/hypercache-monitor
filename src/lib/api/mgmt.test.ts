import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clusterMembersSchema,
  clusterRingSchema,
  fetchMgmt,
  heartbeatSchema,
  vnodeSchema,
} from "./mgmt";

// The management listener has no OpenAPI document, so these fixtures are
// the record of its wire format. They are copied from a running cluster.

function members(...states: string[]) {
  return {
    replication: 3,
    virtualNodes: 64,
    members: states.map((state, i) => ({
      ID: `node-${i + 1}`,
      Address: `hypercache-${i + 1}:7946`,
      State: state,
      Incarnation: 1,
    })),
  };
}

describe("clusterMembersSchema", () => {
  it("renames the Go field names", () => {
    const parsed = clusterMembersSchema.parse(members("alive"));
    expect(parsed).toEqual({
      replication: 3,
      virtualNodes: 64,
      members: [
        {
          id: "node-1",
          address: "hypercache-1:7946",
          state: "alive",
          incarnation: 1,
        },
      ],
    });
  });

  it("accepts every state the cache reports", () => {
    const parsed = clusterMembersSchema.parse(
      members("alive", "suspect", "dead", "left"),
    );
    expect(parsed.members.map((m) => m.state)).toEqual([
      "alive",
      "suspect",
      "dead",
      "left",
    ]);
  });

  it("reads a state it does not know as unknown instead of failing", () => {
    const parsed = clusterMembersSchema.parse(members("alive", "quarantined"));
    expect(parsed.members.map((m) => m.state)).toEqual(["alive", "unknown"]);
  });

  it("orders members by ID, numbers by value", () => {
    const wire = members("alive", "alive", "alive");
    wire.members[0]!.ID = "node-10";
    wire.members[1]!.ID = "node-2";
    wire.members[2]!.ID = "node-1";
    expect(clusterMembersSchema.parse(wire).members.map((m) => m.id)).toEqual([
      "node-1",
      "node-2",
      "node-10",
    ]);
  });
});

describe("vnodeSchema", () => {
  it("splits hash and owner", () => {
    expect(vnodeSchema.parse("0018e9cedb208d91:node-2")).toEqual({
      hash: "0018e9cedb208d91",
      ownerId: "node-2",
    });
  });

  it("keeps colons that belong to the node ID", () => {
    expect(vnodeSchema.parse("0018e9cedb208d91:rack:7:node-2")).toEqual({
      hash: "0018e9cedb208d91",
      ownerId: "rack:7:node-2",
    });
  });

  it("rejects an entry without a hash", () => {
    expect(vnodeSchema.safeParse("malformed").success).toBe(false);
    expect(vnodeSchema.safeParse("xyz:node-1").success).toBe(false);
  });
});

describe("clusterRingSchema", () => {
  it("parses the vnode list", () => {
    const parsed = clusterRingSchema.parse({
      count: 2,
      vnodes: ["0018e9cedb208d91:node-2", "01170c8bc46262a4:node-4"],
    });
    expect(parsed.count).toBe(2);
    expect(parsed.vnodes[1]).toEqual({
      hash: "01170c8bc46262a4",
      ownerId: "node-4",
    });
  });
});

describe("heartbeatSchema", () => {
  it("parses the counters", () => {
    const parsed = heartbeatSchema.parse({
      heartbeatSuccess: 1624,
      heartbeatFailure: 0,
      nodesRemoved: 0,
      readPrimaryPromote: 0,
    });
    expect(parsed.heartbeatSuccess).toBe(1624);
  });

  it("accepts an empty object, which a non-distributed backend returns", () => {
    expect(heartbeatSchema.parse({})).toEqual({});
  });

  it("rejects a negative counter", () => {
    expect(heartbeatSchema.safeParse({ heartbeatSuccess: -1 }).success).toBe(
      false,
    );
  });
});

describe("fetchMgmt", () => {
  const fetchMock = vi.fn();

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  async function failure(response: Response) {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValueOnce(response);
    return fetchMgmt("default", "config", heartbeatSchema).then(
      () => {
        throw new Error("expected a rejection");
      },
      (err: Error & { status?: number; code?: string }) => err,
    );
  }

  it("reports the message of an error body that has no code", async () => {
    const err = await failure(
      Response.json(
        { error: "distributed backend unsupported" },
        { status: 404 },
      ),
    );
    expect(err.message).toBe("distributed backend unsupported");
    expect(err.status).toBe(404);
  });

  it("keeps the code when the body has one", async () => {
    const err = await failure(
      Response.json(
        { error: "no active cluster session", code: "UNAUTHORIZED" },
        { status: 401 },
      ),
    );
    expect(err.message).toBe("no active cluster session");
    expect(err.code).toBe("UNAUTHORIZED");
  });

  it("reports a plain-text error body", async () => {
    const err = await failure(new Response("Unauthorized", { status: 401 }));
    expect(err.message).toBe("Unauthorized");
    expect(err.status).toBe(401);
  });

  it("falls back to the status when the body is empty", async () => {
    const err = await failure(new Response(null, { status: 503 }));
    expect(err.message).toBe("HTTP 503");
  });

  it("names the route when the answer does not match the schema", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValueOnce(Response.json({ heartbeatSuccess: "x" }));
    await expect(
      fetchMgmt("default", "cluster/heartbeat", heartbeatSchema),
    ).rejects.toThrow(/cluster\/heartbeat/);
  });
});
