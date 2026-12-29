import { describe, expect, it } from "vitest";
import { EntityStore } from "../../src/sim/entities";

describe("EntityStore", () => {
  it("allocates sequential ids and stores fields in flat arrays", () => {
    const s = new EntityStore(16);
    const a = s.alloc(),
      b = s.alloc();
    expect([a, b]).toEqual([0, 1]);
    s.x[a] = 100;
    s.hp[b] = 50;
    expect(s.x[0]).toBe(100);
    expect(s.hp[1]).toBe(50);
    expect(s.x).toBeInstanceOf(Int32Array);
  });
  it("reuses freed slots lowest-first and bumps generation", () => {
    const s = new EntityStore(16);
    const a = s.alloc();
    s.alloc();
    s.alloc();
    const gen = s.gen[a];
    s.free(a);
    expect(s.isAlive(a)).toBe(false);
    const c = s.alloc();
    expect(c).toBe(a);
    expect(s.gen[c]).toBe(gen + 1);
    expect(s.isAlive(c)).toBe(true);
  });
  const resetFieldNames = [
    "def",
    "kind",
    "owner",
    "x",
    "y",
    "hp",
    "order",
    "destX",
    "destY",
    "cooldown",
    "cargo",
    "state",
    "timer",
    "retries",
    "refineryGen",
    "failedFirst",
    "failedSecond",
    "failedThird",
    "targetGen",
  ] as const;
  const dirtyFieldNames = [...resetFieldNames, "targetId"] as const;
  it.each(dirtyFieldNames)("resets %s to its default on realloc", (field) => {
    const s = new EntityStore(4);
    const a = s.alloc();
    dirtyFieldNames.forEach((name, i) => {
      s[name][a] = i + 1;
    });
    s.free(a);
    const b = s.alloc();
    expect(b).toBe(a);
    expect(s[field][b]).toBe(field === "targetId" ? -1 : 0);
  });
  it("iterates alive entities in id order", () => {
    const s = new EntityStore(8);
    const ids = [s.alloc(), s.alloc(), s.alloc(), s.alloc()];
    s.free(ids[1]);
    expect([...s.alive()]).toEqual([0, 2, 3]);
  });
  it("throws when full", () => {
    const s = new EntityStore(1);
    s.alloc();
    expect(() => s.alloc()).toThrow();
  });
  it("tracks the high-water mark across alloc, free and realloc", () => {
    const s = new EntityStore(8);
    expect(s.highWater).toBe(0);
    const ids = [s.alloc(), s.alloc(), s.alloc()];
    expect(s.highWater).toBe(3);
    s.free(ids[2]);
    expect(s.highWater).toBe(3);
    expect(s.alloc()).toBe(ids[2]);
    expect(s.highWater).toBe(3);
    expect(s.alloc()).toBe(3);
    expect(s.highWater).toBe(4);
  });
  it("hands out freed ids lowest-first regardless of free order", () => {
    const s = new EntityStore(8);
    for (let i = 0; i < 5; i++) s.alloc();
    s.free(3);
    s.free(1);
    s.free(4);
    expect([s.alloc(), s.alloc(), s.alloc()]).toEqual([1, 3, 4]);
    expect(s.alloc()).toBe(5);
  });
  it("ignores freeing a dead or never-allocated id", () => {
    const s = new EntityStore(4);
    const a = s.alloc();
    s.free(a);
    const gen = s.gen[a];
    s.free(a);
    s.free(3);
    expect(s.gen[a]).toBe(gen);
    expect(s.alloc()).toBe(a);
    expect(s.alloc()).toBe(1);
  });
  it("reports ids outside the allocated range as not alive", () => {
    const s = new EntityStore(4);
    s.alloc();
    expect(s.isAlive(-1)).toBe(false);
    expect(s.isAlive(1)).toBe(false);
    expect(s.isAlive(99)).toBe(false);
  });
  it("wraps generation at 16 bits", () => {
    const s = new EntityStore(2);
    const a = s.alloc();
    s.gen[a] = 0x0fff;
    s.free(a);
    expect(s.gen[a]).toBe(0x1000);
    expect(s.alloc()).toBe(a);
    s.gen[a] = 0xfffe;
    s.free(a);
    expect(s.gen[a]).toBe(0xffff);
    expect(s.alloc()).toBe(a);
    s.free(a);
    expect(s.gen[a]).toBe(0);
  });
  it("starts allocated ids with targetId -1", () => {
    const s = new EntityStore(2);
    const a = s.alloc();
    const b = s.alloc();
    expect(s.targetId[a]).toBe(-1);
    expect(s.targetId[b]).toBe(-1);
  });
  it("resets targetId to -1 on free", () => {
    const s = new EntityStore(2);
    const a = s.alloc();
    s.targetId[a] = 5;
    s.free(a);
    expect(s.targetId[a]).toBe(-1);
  });
  it("starts allocated ids uncarried and resets carriedBy to -1 on free", () => {
    const s = new EntityStore(2);
    const a = s.alloc();
    expect(s.carriedBy[a]).toBe(-1);
    s.carriedBy[a] = 1;
    s.free(a);
    expect(s.carriedBy[a]).toBe(-1);
  });

  it("counts free and never-used slots when asked for room for several", () => {
    const s = new EntityStore(3);
    expect([s.hasRoom(), s.hasRoom(3), s.hasRoom(4)]).toEqual([true, true, false]);
    const [first] = [s.alloc(), s.alloc()];
    expect([s.hasRoom(1), s.hasRoom(2)]).toEqual([true, false]);
    s.free(first);
    expect([s.hasRoom(2), s.hasRoom(3)]).toEqual([true, false]);
  });
});
