import type { Member, MemberState } from "@/lib/api/mgmt";
import { describe, expect, it } from "vitest";
import { clusterHealth } from "./health";

function members(...states: MemberState[]): Member[] {
  return states.map((state, i) => ({
    id: `node-${i + 1}`,
    address: `10.0.0.${i + 1}:7946`,
    state,
    incarnation: 1,
  }));
}

describe("clusterHealth", () => {
  it("is good when every member is alive", () => {
    const health = clusterHealth(members("alive", "alive", "alive"), 3);
    expect(health.level).toBe("good");
    expect(health.headline).toBe("All 3 nodes are alive");
  });

  it("speaks of one node in the singular", () => {
    expect(clusterHealth(members("alive"), 1).headline).toBe(
      "The node is alive",
    );
  });

  it("warns about a suspect member and names it", () => {
    const health = clusterHealth(members("alive", "suspect", "alive"), 3);
    expect(health.level).toBe("warning");
    expect(health.headline).toBe("node-2 is not answering heartbeats");
    expect(health.detail).toMatch(/2 of 3 nodes are alive/);
  });

  it("counts several suspect members", () => {
    const health = clusterHealth(
      members("alive", "suspect", "suspect", "alive", "alive"),
      3,
    );
    expect(health.headline).toBe("2 nodes are not answering heartbeats");
  });

  it("is serious when a member is dead", () => {
    const health = clusterHealth(members("alive", "dead", "alive", "alive"), 3);
    expect(health.level).toBe("serious");
    expect(health.headline).toBe("node-2 is down");
  });

  it("puts dead before suspect", () => {
    const health = clusterHealth(members("suspect", "dead", "alive"), 2);
    expect(health.level).toBe("serious");
    expect(health.headline).toBe("node-2 is down");
    expect(health.detail).toMatch(/node-1 is not answering heartbeats/);
  });

  it("is critical when no member is alive", () => {
    const health = clusterHealth(members("dead", "suspect"), 2);
    expect(health.level).toBe("critical");
    expect(health.headline).toBe("No node is alive");
  });

  it("does not count a decommissioned member as a problem", () => {
    const health = clusterHealth(members("alive", "alive", "left"), 2);
    expect(health.level).toBe("good");
    expect(health.headline).toBe("Both nodes are alive");
  });

  it("warns when there are fewer nodes than copies asked for", () => {
    const health = clusterHealth(members("alive", "alive"), 3);
    expect(health.level).toBe("warning");
    expect(health.headline).toBe("Both nodes are alive");
    expect(health.detail).toMatch(/2 copies instead of 3/);
  });

  it("is unknown for a state this version does not know", () => {
    const health = clusterHealth(members("alive", "unknown"), 2);
    expect(health.level).toBe("warning");
    expect(health.headline).toBe(
      "node-2 is in a state this monitor does not know",
    );
  });

  it("is critical for an empty member list", () => {
    expect(clusterHealth([], 3).level).toBe("critical");
  });
});
