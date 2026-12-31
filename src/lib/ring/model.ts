import { compareNodeIds, type Vnode } from "@/lib/api/mgmt";
import { xxhash64 } from "./xxhash64";

// The cluster's consistent-hash ring, rebuilt from the vnode list the
// cache reports. It answers the same question the cache's `Ring.Lookup`
// does (`internal/cluster/ring.go`): a hash belongs to the first vnode at
// or after it, and its further owners are the next distinct nodes
// clockwise.

const SPACE = 2 ** 64;

/** A slice of the hash space, as fractions of the full circle. */
export interface RingSegment {
  from: number;
  to: number;
  /** The nodes that hold keys of this slice; the first is the primary. */
  owners: string[];
}

export interface NodeShare {
  /** Fraction of the hash space the node is the primary owner of. */
  primary: number;
  /** Fraction it holds a copy of, as primary or replica. */
  held: number;
}

export interface RingModel {
  /** Nodes with at least one vnode, in ID order. */
  nodes: string[];
  segments: RingSegment[];
  share: Map<string, NodeShare>;
  /** How many nodes hold each key: the replication factor, or fewer nodes. */
  copies: number;
  ownersOf(hash: bigint): string[];
}

export interface NodeArc {
  from: number;
  to: number;
  role: "primary" | "replica";
}

interface Point {
  hash: bigint;
  position: number;
  ownerId: string;
}

export function buildRing(
  vnodes: readonly Vnode[],
  replication: number,
): RingModel {
  const points: Point[] = vnodes
    .map((v) => {
      const hash = BigInt(`0x${v.hash}`);
      return { hash, position: Number(hash) / SPACE, ownerId: v.ownerId };
    })
    .sort((a, b) =>
      a.hash === b.hash
        ? compareNodeIds(a.ownerId, b.ownerId)
        : a.hash < b.hash
          ? -1
          : 1,
    );

  const nodes = [...new Set(points.map((p) => p.ownerId))].sort(compareNodeIds);
  const copies = Math.min(Math.max(replication, 1), nodes.length);

  const ownersFrom = (index: number): string[] => {
    const owners: string[] = [];
    for (let i = 0; owners.length < copies && i < points.length; i++) {
      const id = points[(index + i) % points.length]!.ownerId;
      if (!owners.includes(id)) owners.push(id);
    }
    return owners;
  };

  const segments: RingSegment[] = [];
  const share = new Map<string, NodeShare>(
    nodes.map((id) => [id, { primary: 0, held: 0 }]),
  );

  const add = (from: number, to: number, owners: string[]) => {
    if (to <= from) return;
    segments.push({ from, to, owners });
    owners.forEach((id, rank) => {
      const s = share.get(id)!;
      s.held += to - from;
      if (rank === 0) s.primary += to - from;
    });
  };

  points.forEach((point, index) => {
    const owners = ownersFrom(index);
    add(index === 0 ? 0 : points[index - 1]!.position, point.position, owners);
  });
  // Hashes past the last vnode wrap around to the first.
  if (points.length > 0) {
    add(points[points.length - 1]!.position, 1, ownersFrom(0));
  }

  const ownersOf = (hash: bigint): string[] => {
    if (points.length === 0) return [];
    let low = 0;
    let high = points.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (points[mid]!.hash >= hash) high = mid;
      else low = mid + 1;
    }
    return ownersFrom(low % points.length);
  };

  return { nodes, segments, share, copies, ownersOf };
}

/** The slices one node holds, adjacent ones in the same role joined. */
export function nodeArcs(ring: RingModel, nodeId: string): NodeArc[] {
  const arcs: NodeArc[] = [];
  for (const segment of ring.segments) {
    const rank = segment.owners.indexOf(nodeId);
    if (rank < 0) continue;
    const role = rank === 0 ? "primary" : "replica";
    const last = arcs[arcs.length - 1];
    if (last !== undefined && last.role === role && last.to === segment.from) {
      last.to = segment.to;
    } else {
      arcs.push({ from: segment.from, to: segment.to, role });
    }
  }
  return arcs;
}

/** Where a key sits on the ring. */
export function keyHash(key: string): { hash: bigint; position: number } {
  const hash = xxhash64(key);
  return { hash, position: Number(hash) / SPACE };
}
