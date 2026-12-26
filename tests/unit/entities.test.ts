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
  it("clears fields on alloc", () => {
    const s = new EntityStore(4);
    const a = s.alloc();
    s.hp[a] = 9;
    s.free(a);
    const b = s.alloc();
    expect(s.hp[b]).toBe(0);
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
});
