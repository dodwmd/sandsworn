import { describe, expect, it } from "vitest";
import {
  MAX_RESTRAINT_DEFENCES,
  MAX_RESTRAINT_HOME_RADIUS,
  MAX_RESTRAINT_TICK,
} from "../../src/data/limits";
import { LevelDefSchema } from "../../src/data/schema";
import { level } from "./loaderFixtures";

const RESTRAINT = {
  homeRadius: 12,
  fallbackTick: 14_000,
  probe: { tick: 3000, units: ["scout-buggy"] },
  defence: { structure: "emplacement", max: 2 },
};

type Parsed = ReturnType<typeof LevelDefSchema.safeParse>;

function parse(restraint: unknown): Parsed {
  const base = level("l1", ["b1"]);
  return LevelDefSchema.safeParse({ ...base, enemy: { ...(base.enemy as object), restraint } });
}

function accepts(restraint: unknown): boolean {
  return parse(restraint).success;
}

describe("enemy.restraint", () => {
  it("is optional and accepts a full block", () => {
    expect(LevelDefSchema.safeParse(level("l1", ["b1"])).success).toBe(true);
    expect(accepts(RESTRAINT)).toBe(true);
  });

  it("accepts a block with only the gate fields", () => {
    expect(accepts({ homeRadius: 1, fallbackTick: 0 })).toBe(true);
  });

  it("pins the documented limits", () => {
    expect(MAX_RESTRAINT_TICK).toBe(1_000_000);
    expect(MAX_RESTRAINT_HOME_RADIUS).toBe(1024);
    expect(MAX_RESTRAINT_DEFENCES).toBe(16);
  });

  it("rejects an empty probe list for a house, which would send an empty attack", () => {
    expect(accepts({ ...RESTRAINT, probe: { tick: 1, units: { meridian: [] } } })).toBe(false);
    expect(accepts({ ...RESTRAINT, probe: { tick: 1, units: [] } })).toBe(false);
  });

  it("accepts a per-house probe unit list", () => {
    expect(accepts({ ...RESTRAINT, probe: { tick: 0, units: { a: ["x"], b: ["y"] } } })).toBe(true);
  });

  it("rejects unknown keys and missing gate fields", () => {
    expect(accepts({ ...RESTRAINT, extra: 1 })).toBe(false);
    expect(accepts({ fallbackTick: 1 })).toBe(false);
    expect(accepts({ homeRadius: 1 })).toBe(false);
  });

  it.each([
    { field: "homeRadius", low: 1, below: 0, high: MAX_RESTRAINT_HOME_RADIUS },
    { field: "fallbackTick", low: 0, below: -1, high: MAX_RESTRAINT_TICK },
  ])("$field accepts its bounds and rejects one past them", ({ field, low, below, high }) => {
    for (const ok of [low, high]) expect(accepts({ ...RESTRAINT, [field]: ok })).toBe(true);
    for (const bad of [below, high + 1, 1.5, "3"]) {
      const result = parse({ ...RESTRAINT, [field]: bad });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["enemy", "restraint", field]);
    }
  });

  it("probe.tick accepts 0 and the maximum and rejects one past and below", () => {
    const at = (tick: number): boolean => accepts({ ...RESTRAINT, probe: { tick, units: ["x"] } });
    expect([at(0), at(MAX_RESTRAINT_TICK), at(MAX_RESTRAINT_TICK + 1), at(-1)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("probe.units must not be empty", () => {
    expect(accepts({ ...RESTRAINT, probe: { tick: 0, units: [] } })).toBe(false);
  });

  it("defence.max accepts 1 and the maximum and rejects 0 and one past", () => {
    const at = (max: number): boolean =>
      accepts({ ...RESTRAINT, defence: { structure: "emplacement", max } });
    expect([at(1), at(MAX_RESTRAINT_DEFENCES), at(0), at(MAX_RESTRAINT_DEFENCES + 1)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});
