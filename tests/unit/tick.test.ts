import { describe, expect, it } from "vitest";
import { ONE } from "../../src/sim/fixed";
import { Sim } from "../../src/sim/tick";
import { createWorld, spawnEntity, type Player } from "../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 10, powerUsed: 4, isAI: false },
];

function makeSim(): Sim {
  return new Sim(createWorld({ width: 4, height: 4, seed: 1, players }), Int32Array.of(ONE));
}

describe("Sim.step", () => {
  it("advances exactly one tick per step", () => {
    const sim = makeSim();
    expect(sim.world.tick).toBe(0);
    sim.step();
    expect(sim.world.tick).toBe(1);
    sim.step();
    expect(sim.world.tick).toBe(2);
  });

  it("runs systems in order with the world, before the tick advances", () => {
    const sim = makeSim();
    const calls: string[] = [];
    sim.systems.push((w) => calls.push(`a${w.tick}`));
    sim.systems.push((w) => calls.push(`b${w.tick}`));
    sim.step();
    sim.step();
    expect(calls).toEqual(["a0", "b0", "a1", "b1"]);
  });

  it("returns events emitted by systems once", () => {
    const sim = makeSim();
    sim.systems.push((w) => w.events.push({ type: "buildComplete", id: 9 }));
    expect(sim.step()).toEqual([{ type: "buildComplete", id: 9 }]);
    sim.systems.length = 0;
    expect(sim.step()).toEqual([]);
  });

  it("always registers the movement system first", () => {
    expect(makeSim().systems).toHaveLength(1);
  });

  it("moves an ordered unit without any extra wiring", () => {
    const sim = makeSim();
    const id = spawnEntity(sim.world, { def: 0, kind: 1, owner: 0, x: 0, y: 0, hp: 1 });
    sim.submit({ type: "move", unitIds: [id], x: 2, y: 0 }, 0);
    sim.step();
    expect(sim.world.store.x[id]).toBeGreaterThan(0);
  });
});

describe("Sim.snapshot", () => {
  it("exposes tick and entity arrays up to the high-water mark", () => {
    const sim = makeSim();
    spawnEntity(sim.world, { def: 11, kind: 2, owner: 0, x: 31, y: 41, hp: 51 });
    spawnEntity(sim.world, { def: 12, kind: 3, owner: 1, x: 32, y: 42, hp: 52 });
    sim.step();
    const snap = sim.snapshot();
    expect(snap.tick).toBe(1);
    expect([...snap.def]).toEqual([11, 12]);
    expect([...snap.kind]).toEqual([2, 3]);
    expect([...snap.owner]).toEqual([0, 1]);
    expect([...snap.x]).toEqual([31, 32]);
    expect([...snap.y]).toEqual([41, 42]);
    expect([...snap.hp]).toEqual([51, 52]);
    expect([...snap.alive]).toEqual([1, 1]);
  });

  it.each(["alive", "def", "kind", "owner", "x", "y", "hp"] as const)(
    "detaches %s from the live world",
    (field) => {
      const sim = makeSim();
      const id = spawnEntity(sim.world, { def: 1, kind: 1, owner: 0, x: 10, y: 20, hp: 30 });
      const live = {
        alive: sim.world.store.aliveFlags,
        def: sim.world.store.def,
        kind: sim.world.store.kind,
        owner: sim.world.store.owner,
        x: sim.world.store.x,
        y: sim.world.store.y,
        hp: sim.world.store.hp,
      }[field];
      const snap = sim.snapshot()[field] as Uint8Array;
      const before = snap[id];
      live[id] = 100;
      expect(snap[id]).toBe(before);
      snap[id] = 77;
      expect(live[id]).toBe(100);
    },
  );

  it("marks freed entities not alive", () => {
    const sim = makeSim();
    const id = spawnEntity(sim.world, { def: 1, kind: 1, owner: 0, x: 1, y: 1, hp: 1 });
    spawnEntity(sim.world, { def: 1, kind: 1, owner: 0, x: 1, y: 1, hp: 1 });
    sim.world.store.free(id);
    expect([...sim.snapshot().alive]).toEqual([0, 1]);
  });
});
