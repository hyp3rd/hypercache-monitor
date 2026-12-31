import { describe, expect, it } from "vitest";
import { historyFor } from "./history";

describe("metric history", () => {
  it("starts empty", () => {
    const history = historyFor("empty");
    const snapshot = history.getSnapshot();
    expect(snapshot.samples).toBe(0);
    expect(snapshot.series("WriteAttempts")).toEqual({
      value: 0,
      rate: null,
      rates: [],
    });
  });

  it("turns two samples of a counter into a rate per second", () => {
    const history = historyFor("rates");
    history.record({ WriteAttempts: 100 }, 10_000);
    history.record({ WriteAttempts: 150 }, 15_000);
    const series = history.getSnapshot().series("WriteAttempts");
    expect(series.value).toBe(150);
    expect(series.rate).toBe(10);
    expect(series.rates).toEqual([{ t: 15_000, rate: 10 }]);
  });

  it("leaves a gap where a counter went backwards, as after a restart", () => {
    const history = historyFor("restart");
    history.record({ WriteAttempts: 100 }, 0);
    history.record({ WriteAttempts: 5 }, 5_000);
    history.record({ WriteAttempts: 15 }, 10_000);
    expect(history.getSnapshot().series("WriteAttempts").rates).toEqual([
      { t: 5_000, rate: null },
      { t: 10_000, rate: 2 },
    ]);
  });

  it("ignores a sample that is not newer than the last", () => {
    const history = historyFor("stale");
    history.record({ WriteAttempts: 1 }, 5_000);
    history.record({ WriteAttempts: 9 }, 5_000);
    history.record({ WriteAttempts: 9 }, 4_000);
    expect(history.getSnapshot().samples).toBe(1);
  });

  it("hands out a new snapshot only when a sample arrived", () => {
    const history = historyFor("identity");
    history.record({ WriteAttempts: 1 }, 1_000);
    const first = history.getSnapshot();
    expect(history.getSnapshot()).toBe(first);
    history.record({ WriteAttempts: 2 }, 2_000);
    expect(history.getSnapshot()).not.toBe(first);
  });

  it("tells its subscribers about a new sample", () => {
    const history = historyFor("subscribe");
    let calls = 0;
    const unsubscribe = history.subscribe(() => calls++);
    history.record({ WriteAttempts: 1 }, 1_000);
    unsubscribe();
    history.record({ WriteAttempts: 2 }, 2_000);
    expect(calls).toBe(1);
  });

  it("keeps clusters apart and returns the same history for the same cluster", () => {
    historyFor("a").record({ WriteAttempts: 7 }, 1_000);
    expect(historyFor("a").getSnapshot().series("WriteAttempts").value).toBe(7);
    expect(historyFor("b").getSnapshot().samples).toBe(0);
  });

  it("forgets the oldest samples past its capacity", () => {
    const history = historyFor("capacity", 3);
    for (let i = 0; i < 5; i++) history.record({ WriteAttempts: i }, i * 1_000);
    const snapshot = history.getSnapshot();
    expect(snapshot.samples).toBe(3);
    expect(snapshot.series("WriteAttempts").rates).toHaveLength(2);
  });
});
