import { describe, expect, it } from "vitest";
import { ONE, fromInt, toInt } from "../../src/sim/fixed";
import { WyrmState } from "../../src/sim/wyrmMove";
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

const PINNED = { goal: [7, 3], rngState: 3_663_131_627 };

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

  it("pins the first goal and the generator state for a fixed seed", () => {
    const { sim } = rig(1);
    const id = spawnWyrm(sim, 6, 6);
    sim.step();
    expect([sim.world.store.destX[id], sim.world.store.destY[id]]).toEqual(PINNED.goal);
    expect(sim.world.rngState).toBe(PINNED.rngState);
    expect(sim.world.store.state[id]).toBe(WyrmState.Roam);
  });
});

describe("wyrm with the shipped uneven speeds", () => {
  const shipped = shippedBehavior();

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
