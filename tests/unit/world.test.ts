import { describe, expect, it } from "vitest";
import {
  createWorld,
  despawnEntity,
  drainEvents,
  spawnEntity,
  type Player,
  type SimEvent,
  type WorldInit,
} from "../../src/sim/world";
import type { Terrain } from "../../src/sim/terrain";

const ANY_STRUCTURE_DEF = 3;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 10, powerUsed: 4, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

const init: WorldInit = {
  width: 8,
  height: 6,
  seed: 42,
  players,
};

describe("createWorld", () => {
  it("builds grid, store, players, tick and events", () => {
    const w = createWorld(init);
    expect(w.grid.width).toBe(8);
    expect(w.grid.height).toBe(6);
    expect(w.players).toEqual(players);
    expect(w.tick).toBe(0);
    expect(w.events).toEqual([]);
    expect([...w.store.alive()]).toEqual([]);
  });
  it("builds a silent vibration map the size of the grid", () => {
    const w = createWorld(init);
    expect(w.vibration.cells).toHaveLength(8 * 6);
    expect(w.vibration.strongest().value).toBe(0);
    w.vibration.emit(7, 5, 3);
    expect(w.vibration.at(7, 5)).toBe(3);
    expect(w.vibration.at(0, 0)).toBe(0);
  });
  it("seeds rngState deterministically as an integer", () => {
    const a = createWorld(init);
    const b = createWorld({ ...init });
    const c = createWorld({ ...init, seed: 43 });
    expect(a.rngState).toBe(b.rngState);
    expect(a.rngState).not.toBe(c.rngState);
    expect(Number.isInteger(a.rngState)).toBe(true);
  });
  it("applies optional tiles", () => {
    const tiles: Terrain[] = Array.from({ length: 48 }, (): Terrain => "sand");
    tiles[10] = "rock";
    const w = createWorld({ ...init, tiles });
    expect(w.grid.terrain(2, 1)).toBe("rock");
    expect(w.grid.terrain(1, 2)).toBe("sand");
    expect(w.grid.terrain(0, 0)).toBe("sand");
  });
  it("rejects tiles whose length does not match the grid", () => {
    const tiles: Terrain[] = Array.from({ length: 47 }, (): Terrain => "sand");
    expect(() => createWorld({ ...init, tiles })).toThrow(/tiles length 47/);
  });
  it("copies players so init is not mutated", () => {
    const w = createWorld(init);
    w.players[0].supplies = 1;
    expect(players[0].supplies).toBe(100);
  });
});

describe("spawn and despawn", () => {
  it("goes through the entity store", () => {
    const w = createWorld(init);
    const id = spawnEntity(w, { def: ANY_STRUCTURE_DEF, kind: 2, owner: 1, x: 5, y: 6, hp: 90 });
    expect(w.store.isAlive(id)).toBe(true);
    expect([
      w.store.def[id],
      w.store.kind[id],
      w.store.owner[id],
      w.store.x[id],
      w.store.y[id],
      w.store.hp[id],
    ]).toEqual([ANY_STRUCTURE_DEF, 2, 1, 5, 6, 90]);
    despawnEntity(w, id);
    expect(w.store.isAlive(id)).toBe(false);
  });
});

describe("events", () => {
  it("drains and clears", () => {
    const w = createWorld(init);
    const events: SimEvent[] = [
      { type: "wyrmWarning", assetId: 2, owner: 0, x: 3, y: 4 },
      { type: "unitDevoured", id: 7, owner: 1, x: 5, y: 6 },
      { type: "structureDestroyed", id: 8, owner: 1, x: 7, y: 8, w: 2, h: 2 },
      { type: "buildComplete", id: 9 },
      { type: "victory", player: 0 },
      { type: "defeat", player: 1 },
    ];
    w.events.push(...events);
    expect(drainEvents(w)).toEqual(events);
    expect(w.events).toEqual([]);
    expect(drainEvents(w)).toEqual([]);
  });
});
