import { describe, expect, it } from "vitest";
import { buildRing, keyHash, nodeArcs } from "./model";

const hex = (n: bigint) => n.toString(16).padStart(16, "0");

// Four vnodes at the quarter points of the hash space.
const Q = 1n << 62n;
const quarters = [
  { hash: hex(Q), ownerId: "a" },
  { hash: hex(2n * Q), ownerId: "b" },
  { hash: hex(3n * Q), ownerId: "a" },
  { hash: hex(4n * Q - 1n), ownerId: "c" },
];

describe("buildRing", () => {
  it("gives a hash to the first vnode at or after it, then to the next distinct nodes", () => {
    const ring = buildRing(quarters, 2);
    expect(ring.ownersOf(0n)).toEqual(["a", "b"]);
    expect(ring.ownersOf(Q)).toEqual(["a", "b"]);
    expect(ring.ownersOf(Q + 1n)).toEqual(["b", "a"]);
    expect(ring.ownersOf(2n * Q + 1n)).toEqual(["a", "c"]);
    expect(ring.ownersOf(3n * Q + 1n)).toEqual(["c", "a"]);
  });

  it("wraps past the last vnode to the first", () => {
    const ring = buildRing(
      [
        { hash: hex(Q), ownerId: "a" },
        { hash: hex(2n * Q), ownerId: "b" },
      ],
      1,
    );
    expect(ring.ownersOf(3n * Q)).toEqual(["a"]);
  });

  it("never lists more owners than there are nodes", () => {
    const ring = buildRing(quarters, 5);
    expect(ring.ownersOf(0n)).toEqual(["a", "b", "c"]);
  });

  it("sorts vnodes that arrive out of order", () => {
    const ring = buildRing(quarters.toReversed(), 2);
    expect(ring.ownersOf(Q + 1n)).toEqual(["b", "a"]);
  });

  it("lists the nodes in ID order", () => {
    const ring = buildRing(
      [
        { hash: hex(Q), ownerId: "node-10" },
        { hash: hex(2n * Q), ownerId: "node-2" },
      ],
      1,
    );
    expect(ring.nodes).toEqual(["node-2", "node-10"]);
  });

  it("measures the share of the hash space each node is primary for and holds", () => {
    const ring = buildRing(quarters, 2);
    expect(ring.share.get("a")?.primary).toBeCloseTo(0.5);
    expect(ring.share.get("b")?.primary).toBeCloseTo(0.25);
    expect(ring.share.get("c")?.primary).toBeCloseTo(0.25);
    // a is in every owner list; b backs up the first and c the third quarter.
    expect(ring.share.get("a")?.held).toBeCloseTo(1);
    expect(ring.share.get("b")?.held).toBeCloseTo(0.5);
    expect(ring.share.get("c")?.held).toBeCloseTo(0.5);
  });

  it("handles an empty ring", () => {
    const ring = buildRing([], 3);
    expect(ring.nodes).toEqual([]);
    expect(ring.ownersOf(0n)).toEqual([]);
  });
});

describe("nodeArcs", () => {
  it("joins neighbouring slices a node holds in the same role", () => {
    const ring = buildRing(quarters, 2);
    // a is primary for quarters 1 and 3 and a replica for 2 and 4.
    expect(nodeArcs(ring, "a")).toEqual([
      { from: 0, to: 0.25, role: "primary" },
      { from: 0.25, to: 0.5, role: "replica" },
      { from: 0.5, to: 0.75, role: "primary" },
      { from: 0.75, to: 1, role: "replica" },
    ]);
    // b is a replica for quarter 1 and primary for quarter 2.
    expect(nodeArcs(ring, "b")).toEqual([
      { from: 0, to: 0.25, role: "replica" },
      { from: 0.25, to: 0.5, role: "primary" },
    ]);
  });

  it("joins slices across consecutive vnodes of one node", () => {
    const ring = buildRing(
      [
        { hash: hex(Q), ownerId: "a" },
        { hash: hex(2n * Q), ownerId: "a" },
        { hash: hex(4n * Q - 1n), ownerId: "b" },
      ],
      1,
    );
    expect(nodeArcs(ring, "a")).toEqual([
      { from: 0, to: 0.5, role: "primary" },
    ]);
  });
});

describe("keyHash", () => {
  it("places a key where the cache does", () => {
    const { hash, position } = keyHash("greeting");
    expect(hex(hash)).toBe("e7c5ca42cd4bed7f");
    expect(position).toBeCloseTo(0xe7c5 / 0x10000, 4);
  });
});
