import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import { fromInt } from "../../src/sim/fixed";
import type { Fog } from "../../src/sim/fog";
import { installFog } from "../../src/sim/fogSystem";
import { fogVis, visibleEntityIds } from "../../src/sim/fogSnapshot";
import { sightTable } from "../../src/sim/sight";
import { Sim } from "../../src/sim/tick";
import { createWorld, despawnEntity, spawnEntity, type Player } from "../../src/sim/world";

const UNIT = 1;
const STRUCTURE = 2;
const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];
const tables = { unit: Int32Array.of(3), structure: Int32Array.of(2) };

type AddEntity = (owner: number, kind: number, x: number, y: number) => number;

function setup(size = 32, sight = tables): { sim: Sim; fog: Fog; add: AddEntity } {
  const sim = new Sim(createWorld({ width: size, height: size, seed: 1, players }));
  const fog = installFog(sim, sight);
  const add = (owner: number, kind: number, x: number, y: number): number =>
    spawnEntity(sim.world, { def: 0, kind, owner, x: fromInt(x), y: fromInt(y), hp: 10 });
  return { sim, fog, add };
}

describe("sightTable", () => {
  it("converts thousandths of a tile to whole tiles by definition order", () => {
    expect([...sightTable([{ sight: 5000 }, { sight: 1999 }, { sight: 0 }])]).toEqual([5, 1, 0]);
  });

  it("gives every shipped unit and structure a positive sight", () => {
    expect([...sightTable(units)].every((tiles) => tiles > 0)).toBe(true);
    expect([...sightTable(structures)].every((tiles) => tiles > 0)).toBe(true);
  });
});

describe("fog system", () => {
  it("reveals cells within a unit's sight radius", () => {
    const { sim, fog, add } = setup();
    add(0, UNIT, 10, 10);
    sim.step();
    expect(fog.stateAt(0, 13, 10)).toBe(VISIBLE);
    expect(fog.stateAt(0, 14, 10)).toBe(HIDDEN);
    expect(fog.stateAt(1, 10, 10)).toBe(HIDDEN);
  });

  it("reveals cells within a structure's sight radius", () => {
    const { sim, fog, add } = setup();
    add(1, STRUCTURE, 20, 20);
    sim.step();
    expect(fog.stateAt(1, 22, 20)).toBe(VISIBLE);
    expect(fog.stateAt(1, 23, 20)).toBe(HIDDEN);
  });

  it("keeps cells explored after the viewer leaves or dies", () => {
    const { sim, fog, add } = setup();
    const id = add(0, UNIT, 10, 10);
    sim.step();
    despawnEntity(sim.world, id);
    sim.step();
    expect(fog.stateAt(0, 10, 10)).toBe(EXPLORED);
  });

  it("follows a unit as it moves", () => {
    const { sim, fog, add } = setup();
    const id = add(0, UNIT, 10, 10);
    sim.step();
    sim.world.store.x[id] = fromInt(20);
    sim.step();
    expect(fog.stateAt(0, 10, 10)).toBe(EXPLORED);
    expect(fog.stateAt(0, 20, 10)).toBe(VISIBLE);
  });

  it("treats an out-of-table definition as seeing only its own cell", () => {
    const { sim, fog, add } = setup();
    const id = add(0, UNIT, 5, 5);
    sim.world.store.def[id] = 1;
    sim.step();
    expect(fog.stateAt(0, 5, 5)).toBe(VISIBLE);
    expect(fog.stateAt(0, 6, 5)).toBe(HIDDEN);
  });

  it("ignores entities with no valid owner", () => {
    const { sim, fog, add } = setup();
    add(-1, UNIT, 5, 5);
    add(7, UNIT, 5, 5);
    sim.step();
    expect(fog.stateAt(0, 5, 5)).toBe(HIDDEN);
  });

  it("is deterministic", () => {
    const run = (): number[] => {
      const { sim, fog, add } = setup();
      add(0, UNIT, 3, 4);
      add(1, STRUCTURE, 25, 9);
      for (let i = 0; i < 3; i++) sim.step();
      return [...fogVis(fog, 0), ...fogVis(fog, 1)];
    };
    expect(run()).toEqual(run());
  });
});

describe("fog-filtered visibility", () => {
  it("includes own entities, visible enemies and omits enemies in fog", () => {
    const { sim, fog, add } = setup();
    const mine = add(0, UNIT, 10, 10);
    const near = add(1, UNIT, 12, 10);
    const far = add(1, UNIT, 25, 25);
    sim.step();
    expect([...visibleEntityIds(sim.world, fog, 0)]).toEqual([mine, near]);
    expect([...visibleEntityIds(sim.world, fog, 1)]).toEqual([mine, near, far]);
  });

  it("applies the same rule to the AI player", () => {
    const { sim, fog, add } = setup();
    const human = add(0, UNIT, 10, 10);
    const ai = add(1, UNIT, 11, 10);
    sim.step();
    expect(visibleEntityIds(sim.world, fog, 1)).toContain(human);
    sim.world.store.x[ai] = fromInt(30);
    sim.step();
    expect(visibleEntityIds(sim.world, fog, 1)).not.toContain(human);
  });

  it("hides an enemy that walks out of sight but keeps the cell explored", () => {
    const { sim, fog, add } = setup();
    add(0, UNIT, 10, 10);
    const enemy = add(1, UNIT, 12, 10);
    sim.step();
    sim.world.store.x[enemy] = fromInt(28);
    sim.step();
    expect(visibleEntityIds(sim.world, fog, 0)).not.toContain(enemy);
    expect(fog.stateAt(0, 12, 10)).toBe(VISIBLE);
  });

  it("omits dead entities and out-of-map entities", () => {
    const { sim, fog, add } = setup();
    add(0, UNIT, 10, 10);
    const dead = add(0, UNIT, 11, 10);
    const outside = add(1, UNIT, 40, 40);
    despawnEntity(sim.world, dead);
    sim.step();
    const ids = visibleEntityIds(sim.world, fog, 0);
    expect(ids).not.toContain(dead);
    expect(ids).not.toContain(outside);
  });

  it("always includes the player's own entities, even off the map", () => {
    const { sim, fog, add } = setup();
    const own = add(0, UNIT, 40, 40);
    sim.step();
    expect(visibleEntityIds(sim.world, fog, 0)).toContain(own);
  });

  it("exposes the player's fog grid as the snapshot vis array", () => {
    const { sim, fog, add } = setup(8);
    add(0, UNIT, 1, 1);
    sim.step();
    const vis = fogVis(fog, 0);
    expect(vis).toHaveLength(64);
    expect(vis[9]).toBe(VISIBLE);
    expect(vis[63]).toBe(HIDDEN);
  });
});

describe("fog system on a full-size map", () => {
  it("keeps visible cells bounded by the sight discs of 300 units on 128x128", () => {
    const { sim, fog, add } = setup(128, { unit: Int32Array.of(9), structure: Int32Array.of(9) });
    for (let i = 0; i < 150; i++) add(0, UNIT, (i * 7) % 128, (i * 13) % 128);
    for (let i = 0; i < 150; i++) add(1, UNIT, (i * 11) % 128, (i * 5) % 128);
    sim.step();
    const first = fogVis(fog, 0);
    sim.step();
    const visible = first.filter((cell) => cell === VISIBLE).length;
    expect(fogVis(fog, 0)).toEqual(first);
    expect(visible).toBeGreaterThan(150);
    expect(visible).toBeLessThanOrEqual(150 * 253);
  });
});
