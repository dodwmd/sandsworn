import { describe, expect, it } from "vitest";
import { toInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import type { Terrain } from "../../src/sim/terrain";
import { SIZE, rig, spawnWyrm, tilesWith } from "./support/wyrmFixture";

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
      if (before.state === 1 && store.state[id] === 1) {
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
