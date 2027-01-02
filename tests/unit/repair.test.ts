import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { repairsOf } from "../../src/sim/production-repair";
import type { Sim } from "../../src/sim/tick";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import {
  addStructure,
  DEFS,
  makeProduction,
  RULES,
  send,
  stepAll,
  supplies,
  withWorks,
} from "./support/productionFixture";

const repair = (sim: Sim, structureId: number, player = 0): string[] =>
  send(sim, { type: "repair", structureId }, player);

const hpOf = (sim: Sim, id: number): number => sim.world.store.hp[id];
const maxHpOf = (name: string): number => DEFS.structure(name)?.def.hp ?? 0;

function damagedWorks(lost: number): { sim: Sim; works: number } {
  const rig = withWorks();
  rig.sim.world.store.hp[rig.works] = maxHpOf("works") - lost;
  return rig;
}

describe("repair", () => {
  it("gains the configured hp per second while on", () => {
    const { sim, works } = damagedWorks(200);
    expect(repair(sim, works)).toEqual([]);
    const start = hpOf(sim, works);
    stepAll(sim, TICKS_PER_SECOND);
    expect(hpOf(sim, works) - start).toBe(RULES.repairHpPerSecond);
  });

  it("spreads a fractional rate over the ticks, holding back the first", () => {
    const sim = makeProduction({ ...RULES, repairHpPerSecond: 10 });
    addStructure(sim, "yard", 0, [2, 2]);
    const plant = addStructure(sim, "plant", 0, [6, 2]);
    sim.world.store.hp[plant] = 100;
    repair(sim, plant);
    expect(hpOf(sim, plant)).toBe(100);
    stepAll(sim, TICKS_PER_SECOND - 1);
    expect(hpOf(sim, plant)).toBe(100 + 10);
  });

  it("spends supplies pro rata to the hp restored", () => {
    const { sim, works } = damagedWorks(200);
    const before = supplies(sim);
    const cost = DEFS.structure("works")?.def.cost ?? 0;
    repair(sim, works);
    stepAll(sim, TICKS_PER_SECOND * 5);
    const restored = hpOf(sim, works) - (maxHpOf("works") - 200);
    const owed = Math.floor((cost * RULES.repairCostPercent * restored) / (100 * maxHpOf("works")));
    expect(restored).toBeGreaterThan(0);
    expect(owed).toBeGreaterThan(0);
    expect(before - supplies(sim)).toBe(owed);
  });

  it("stops at full hp and spends nothing more", () => {
    const { sim, works } = damagedWorks(3);
    repair(sim, works);
    stepAll(sim, TICKS_PER_SECOND);
    expect(hpOf(sim, works)).toBe(maxHpOf("works"));
    expect(repairsOf(sim.world, 0)).toEqual([]);
    const after = supplies(sim);
    stepAll(sim, TICKS_PER_SECOND);
    expect(supplies(sim)).toBe(after);
  });

  it("refuses a structure at full hp", () => {
    const { sim, works } = withWorks();
    expect(repair(sim, works)).toEqual(["fullHealth"]);
    expect(repairsOf(sim.world, 0)).toEqual([]);
  });

  it("toggles off with a second command", () => {
    const { sim, works } = damagedWorks(200);
    repair(sim, works);
    expect(repairsOf(sim.world, 0)).toEqual([{ structure: works, paused: false }]);
    expect(repair(sim, works)).toEqual([]);
    const held = hpOf(sim, works);
    stepAll(sim, TICKS_PER_SECOND);
    expect(hpOf(sim, works)).toBe(held);
    expect(repairsOf(sim.world, 0)).toEqual([]);
  });

  it("pauses when supplies run out and resumes when they are back", () => {
    const { sim, works } = damagedWorks(200);
    sim.world.players[0].supplies = 0;
    repair(sim, works);
    stepAll(sim, TICKS_PER_SECOND);
    const stalled = hpOf(sim, works);
    expect(stalled - (maxHpOf("works") - 200)).toBeLessThan(RULES.repairHpPerSecond);
    expect(repairsOf(sim.world, 0)).toEqual([{ structure: works, paused: true }]);
    expect(supplies(sim)).toBe(0);
    stepAll(sim, TICKS_PER_SECOND);
    expect(hpOf(sim, works)).toBe(stalled);
    sim.world.players[0].supplies = 500;
    stepAll(sim, TICKS_PER_SECOND);
    expect(hpOf(sim, works)).toBeGreaterThan(stalled);
    expect(repairsOf(sim.world, 0)).toEqual([{ structure: works, paused: false }]);
  });

  it("is cancelled when the structure is sold", () => {
    const { sim, works } = damagedWorks(200);
    repair(sim, works);
    send(sim, { type: "sell", structureId: works });
    stepAll(sim, 2);
    expect(repairsOf(sim.world, 0)).toEqual([]);
    expect(sim.world.production.repair.size).toBe(0);
  });

  it("does not pass to a structure that reuses the freed id", () => {
    const { sim, works } = damagedWorks(200);
    repair(sim, works);
    sim.world.store.free(works);
    expect(addStructure(sim, "works", 0, [10, 2])).toBe(works);
    sim.world.store.hp[works] = 10;
    stepAll(sim, TICKS_PER_SECOND);
    expect(hpOf(sim, works)).toBe(10);
    expect(sim.world.production.repair.size).toBe(0);
  });

  it("keeps repairing while the structure is taking damage", () => {
    const { sim, works } = damagedWorks(200);
    repair(sim, works);
    for (let second = 0; second < 3; second++) {
      const before = hpOf(sim, works);
      sim.world.store.hp[works] -= 5;
      stepAll(sim, TICKS_PER_SECOND);
      expect(hpOf(sim, works)).toBe(before - 5 + RULES.repairHpPerSecond);
    }
    expect(repairsOf(sim.world, 0)).toHaveLength(1);
  });

  it("refuses another seat's structure", () => {
    const { sim } = withWorks();
    const theirs = addStructure(sim, "works", 1, [14, 14]);
    sim.world.store.hp[theirs] = 1;
    expect(repair(sim, theirs)).toEqual(["wrongOwner"]);
    expect(sim.world.production.repair.size).toBe(0);
  });

  it("refuses a seat's unit as an invalid target", () => {
    const { sim } = withWorks();
    const grunt = DEFS.unit("grunt")?.index ?? 0;
    const id = sim.world.store.alloc();
    sim.world.store.def[id] = grunt;
    sim.world.store.owner[id] = 0;
    expect(repair(sim, id)).toEqual(["invalidTarget"]);
  });

  it("lists only the viewer's own repairs", () => {
    const { sim, works } = damagedWorks(200);
    const theirs = addStructure(sim, "works", 1, [14, 14]);
    sim.world.store.hp[theirs] = 1;
    repair(sim, works);
    repair(sim, theirs, 1);
    expect(repairsOf(sim.world, 0)).toEqual([{ structure: works, paused: false }]);
    expect(repairsOf(sim.world, 1)).toEqual([{ structure: theirs, paused: false }]);
  });

  it("replays to the same world hash, and differs from a run without repair", () => {
    const run = (withRepair: boolean): string => {
      const { sim, works } = damagedWorks(200);
      if (withRepair) repair(sim, works);
      else stepAll(sim, 1);
      stepAll(sim, 50);
      return hashWorld(sim.world);
    };
    expect(run(true)).toBe(run(true));
    expect(run(true)).not.toBe(run(false));
  });

  it("hashes the paused flag and the carried cost fraction", () => {
    const { sim, works } = damagedWorks(200);
    repair(sim, works);
    const state = sim.world.production.repair.get(works);
    if (!state) throw new Error("no repair state");
    const base = hashWorld(sim.world);
    const changed = (patch: Partial<typeof state>): string => {
      const before = { ...state };
      Object.assign(state, patch);
      const hash = hashWorld(sim.world);
      Object.assign(state, before);
      return hash;
    };
    expect(changed({ paused: !state.paused })).not.toBe(base);
    expect(changed({ remainder: state.remainder + 1 })).not.toBe(base);
    expect(hashWorld(sim.world)).toBe(base);
  });
});
