import { describe, expect, it } from "vitest";
import { ONE, fromInt, toInt } from "../../src/sim/fixed";
import { Rng } from "../../src/sim/rng";
import { WyrmState } from "../../src/sim/wyrm/wyrmMove";
import type { Sim } from "../../src/sim/tick";
import type { Terrain } from "../../src/sim/terrain";
import {
  SIZE,
  fixtureBehavior,
  rig,
  setPeak,
  shippedBehavior,
  spawnWyrm,
  tilesWith,
} from "./support/wyrmFixture";

function visited(sim: Sim, id: number, ticks: number): Set<string> {
  const tiles = new Set<string>();
  for (let i = 0; i < ticks; i++) {
    sim.step();
    tiles.add(`${String(toInt(sim.world.store.x[id]))},${String(toInt(sim.world.store.y[id]))}`);
  }
  return tiles;
}

describe("wyrm roaming pattern", () => {
  it("roams in every direction across open sand", () => {
    const { sim } = rig(6);
    const id = spawnWyrm(sim, 6, 6);
    const reach = { left: false, right: false, up: false, down: false };
    for (let i = 0; i < 300; i++) {
      sim.step();
      const { x, y } = sim.world.store;
      reach.left ||= toInt(x[id]) < 6;
      reach.right ||= toInt(x[id]) > 6;
      reach.up ||= toInt(y[id]) < 6;
      reach.down ||= toInt(y[id]) > 6;
    }
    expect(reach).toEqual({ left: true, right: true, up: true, down: true });
  });

  it("keeps its roam goal until it arrives and then picks the next one at once", () => {
    const { sim } = rig(8);
    const id = spawnWyrm(sim, 6, 6);
    let idleTicks = 0;
    let keptGoals = 0;
    for (let i = 0; i < 200; i++) {
      const { store } = sim.world;
      const before = { x: store.x[id], y: store.y[id], state: store.state[id] };
      const goal = [store.destX[id], store.destY[id]];
      sim.step();
      if (before.state === WyrmState.Roam && store.state[id] === WyrmState.Roam) {
        expect([store.destX[id], store.destY[id]]).toEqual(goal);
        keptGoals++;
      }
      if (store.x[id] === before.x && store.y[id] === before.y) idleTicks++;
    }
    expect(keptGoals).toBeGreaterThan(20);
    expect(idleTicks).toBeLessThan(10);
  });

  it("keeps trying new goals along a one tile wide strip", () => {
    const strip = tilesWith([]).map((_, index): Terrain =>
      Math.floor(index / SIZE) === 5 ? "sand" : "rock",
    );
    const { sim } = rig(11, strip);
    const id = spawnWyrm(sim, 5, 5);
    expect(visited(sim, id, 150).size).toBeGreaterThan(5);
  });

  it("abandons a roam goal that is behind rock", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const strip = tilesWith([]).map((_, index): Terrain =>
        Math.floor(index / SIZE) === 5 ? "sand" : "rock",
      );
      strip[5 * SIZE + 6] = "rock";
      const { sim } = rig(seed, strip);
      const id = spawnWyrm(sim, 5, 5);
      expect(visited(sim, id, 150).size, `seed ${String(seed)}`).toBeGreaterThan(2);
    }
  });
});

interface Pick {
  readonly dx: number;
  readonly dy: number;
}

function collectPicks(sim: Sim, id: number, ticks: number): Pick[] {
  const picks: Pick[] = [];
  for (let i = 0; i < ticks; i++) {
    const { store } = sim.world;
    const origin = { x: toInt(store.x[id]), y: toInt(store.y[id]) };
    const seed = sim.world.rngState;
    sim.step();
    if (sim.world.rngState === seed) continue;
    picks.push({ dx: store.destX[id] - origin.x, dy: store.destY[id] - origin.y });
  }
  return picks;
}

describe("wyrm roam goal draw", () => {
  const radius = fixtureBehavior.roamRadius / 1000;

  it("draws goals within the roam radius of where it stands, reaching both extremes", () => {
    const { sim } = rig(21);
    const id = spawnWyrm(sim, 6, 6);
    const picks = collectPicks(sim, id, 3000);
    const reached = (values: number[]): number[] => [...new Set(values)].sort((a, b) => a - b);
    expect(picks.length).toBeGreaterThan(200);
    const span = Array.from({ length: 2 * radius + 1 }, (_, i) => i - radius);
    expect(reached(picks.map((p) => p.dx))).toEqual(span);
    expect(reached(picks.map((p) => p.dy))).toEqual(span);
  });

  it("draws the goal offset x first, then y, from the world generator", () => {
    const { sim } = rig(1);
    const id = spawnWyrm(sim, 6, 6);
    sim.step();
    const rng = new Rng(1);
    const dx = rng.int(-radius, radius);
    const dy = rng.int(-radius, radius);
    expect([sim.world.store.destX[id], sim.world.store.destY[id]]).toEqual([6 + dx, 6 + dy]);
    expect(sim.world.rngState).toBe(rng.state);
    expect(sim.world.store.state[id]).toBe(WyrmState.Roam);
  });

  it("makes every attempt and no more when no candidate is open sand", () => {
    const { sim } = rig(
      1,
      tilesWith([[6, 6]]).map((): Terrain => "rock"),
    );
    spawnWyrm(sim, 6, 6);
    sim.step();
    const rng = new Rng(1);
    for (let draw = 0; draw < 2 * 8; draw++) rng.int(-radius, radius);
    expect(sim.world.rngState).toBe(rng.state);
  });
});

describe("wyrm after a hunt ends mid-roam", () => {
  it("hunts, then draws a fresh goal from where it stands instead of resuming the old one", () => {
    const { sim, vibration } = rig(1);
    const id = spawnWyrm(sim, 6, 6);
    const { store } = sim.world;
    sim.step();
    expect(store.state[id]).toBe(WyrmState.Roam);
    setPeak(vibration, 9, 9, 100);
    sim.step();
    expect(store.state[id]).toBe(WyrmState.Hunt);
    setPeak(vibration, 9, 9, 0);
    const drawFrom = new Rng(sim.world.rngState);
    const origin = { x: toInt(store.x[id]), y: toInt(store.y[id]) };
    const expectedGoal = [origin.x + drawFrom.int(-3, 3), origin.y + drawFrom.int(-3, 3)];
    sim.step();
    expect(sim.world.rngState).toBe(drawFrom.state);
    expect([store.destX[id], store.destY[id]]).toEqual(expectedGoal);
    expect(store.state[id]).toBe(WyrmState.Roam);
  });
});

describe("wyrm with speeds that do not divide a tile", () => {
  const shipped = { ...shippedBehavior(), roamSpeed: 400, huntSpeed: 900 };

  it("lands exactly on a hunted tile and stays there", () => {
    const { sim, vibration } = rig(1, undefined, shipped);
    const id = spawnWyrm(sim, 2, 6);
    setPeak(vibration, 5, 8, 9);
    for (let i = 0; i < 12; i++) sim.step();
    expect([sim.world.store.x[id], sim.world.store.y[id]]).toEqual([fromInt(5), fromInt(8)]);
    sim.step();
    expect([sim.world.store.x[id], sim.world.store.y[id]]).toEqual([fromInt(5), fromInt(8)]);
  });

  it("lands exactly on each roam goal and then picks a new one", () => {
    const { sim } = rig(3, undefined, shipped);
    const id = spawnWyrm(sim, 6, 6);
    let arrivals = 0;
    for (let i = 0; i < 1500; i++) {
      const { store } = sim.world;
      const before = { x: store.x[id], y: store.y[id], state: store.state[id] };
      sim.step();
      const moved = store.x[id] !== before.x || store.y[id] !== before.y;
      if (before.state !== WyrmState.Roam || store.state[id] !== WyrmState.Idle || !moved) continue;
      arrivals++;
      expect([store.x[id], store.y[id]]).toEqual([
        fromInt(store.destX[id]),
        fromInt(store.destY[id]),
      ]);
      const seed = sim.world.rngState;
      sim.step();
      expect(sim.world.rngState).not.toBe(seed);
    }
    expect(arrivals).toBeGreaterThan(10);
  });

  it("does not skip a one tile rock wall while hunting", () => {
    const wall = Array.from({ length: SIZE }, (_, y) => [6, y] as const);
    const { sim, vibration } = rig(1, tilesWith(wall), shipped);
    const id = spawnWyrm(sim, 2, 6);
    setPeak(vibration, 10, 6, 9);
    for (let i = 0; i < 60; i++) sim.step();
    expect(sim.world.store.x[id]).toBeLessThan(fromInt(6));
    expect(sim.world.store.x[id]).toBeGreaterThan(fromInt(5) - ONE);
  });
});
