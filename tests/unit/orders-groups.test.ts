import { describe, expect, it } from "vitest";
import { ONE } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { assertNoSharedTiles, makeSim, order, tile, unit } from "./support/orderFixture";
import type { Sim } from "../../src/sim/tick";

const SPEED_90 = Math.floor((90 * ONE) / 1000);

function spawnBlock(sim: Sim, side: number): number[] {
  const ids: number[] = [];
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) ids.push(unit(sim, column, row));
  }
  return ids;
}

function distanceToTarget(sim: Sim, id: number, x: number, y: number): number {
  const [tx, ty] = tile(sim, id);
  return Math.max(Math.abs(tx - x), Math.abs(ty - y));
}

function runTicks(sim: Sim, ticks: number): void {
  for (let tick = 0; tick < ticks; tick++) sim.step();
}

describe("group moves to one tile", () => {
  it("brings a 3x3 block to within two tiles of the target without overlap", () => {
    const sim = makeSim(SPEED_90, 20);
    const ids = spawnBlock(sim, 3);
    order(sim, { type: "move", unitIds: ids, x: 15, y: 15 });
    runTicks(sim, 600);
    for (const id of ids) {
      expect(distanceToTarget(sim, id, 15, 15)).toBeLessThanOrEqual(2);
      expect(sim.world.store.order[id]).toBe(Order.Idle);
    }
    assertNoSharedTiles(sim, ids);
  });

  it("gives every unit of a shared destination its own goal tile, the nearest unit first", () => {
    const sim = makeSim(SPEED_90, 20);
    const ids = spawnBlock(sim, 3);
    order(sim, { type: "move", unitIds: [...ids].reverse(), x: 15, y: 15 });
    sim.step();
    const { destX, destY } = sim.world.store;
    const goals = new Set(ids.map((id) => `${String(destX[id])},${String(destY[id])}`));
    expect(goals.size).toBe(ids.length);
    const nearest = ids[ids.length - 1];
    expect([destX[nearest], destY[nearest]]).toEqual([15, 15]);
  });

  it("breaks a tie in distance by the lower id", () => {
    const sim = makeSim(SPEED_90, 20);
    const [left, right] = [unit(sim, 10, 15), unit(sim, 20 - 5, 10)];
    order(sim, { type: "move", unitIds: [right, left], x: 15, y: 15 });
    sim.step();
    const { destX, destY } = sim.world.store;
    expect([destX[left], destY[left]]).toEqual([15, 15]);
    expect([destX[right], destY[right]]).not.toEqual([15, 15]);
  });

  it("brings 300 units to within fifteen tiles of one target and ends every order", () => {
    const sim = makeSim(ONE / 2, 50);
    const ids: number[] = [];
    for (let row = 0; row < 15; row++) {
      for (let column = 0; column < 20; column++) ids.push(unit(sim, column, row));
    }
    order(sim, { type: "move", unitIds: ids, x: 40, y: 40 });
    runTicks(sim, 1500);
    const stragglers = ids.filter((id) => distanceToTarget(sim, id, 40, 40) > 15);
    expect(stragglers).toEqual([]);
    expect(ids.filter((id) => sim.world.store.order[id] !== Order.Idle)).toEqual([]);
    assertNoSharedTiles(sim, ids);
  }, 20000);

  it("keeps a unit boxed in by moving units waiting instead of dropping its order", () => {
    const sim = makeSim(SPEED_90, 20);
    const ids = spawnBlock(sim, 2);
    order(sim, { type: "move", unitIds: ids, x: 15, y: 15 });
    runTicks(sim, 400);
    for (const id of ids) expect(distanceToTarget(sim, id, 15, 15)).toBeLessThanOrEqual(2);
  });

  it("gives 300 units 300 distinct goal tiles on a wide map", () => {
    const sim = makeSim(SPEED_90, 50);
    const ids = Array.from({ length: 300 }, (_, index) =>
      unit(sim, index % 50, Math.floor(index / 50)),
    );
    order(sim, { type: "move", unitIds: ids, x: 25, y: 25 });
    sim.step();
    const { destX, destY } = sim.world.store;
    const goals = new Set(ids.map((id) => `${String(destX[id])},${String(destY[id])}`));
    expect(goals.size).toBe(300);
  });

  it("spreads 700 units over exactly the 25x25 tiles within twelve of the target", () => {
    const sim = makeSim(SPEED_90, 80);
    const ids = Array.from({ length: 700 }, (_, index) =>
      unit(sim, index % 35, Math.floor(index / 35)),
    );
    order(sim, { type: "move", unitIds: ids, x: 40, y: 40 });
    sim.step();
    const { destX, destY } = sim.world.store;
    const goals = ids.map((id) => [destX[id], destY[id]] as const);
    expect(new Set(goals.map(([x, y]) => `${String(x)},${String(y)}`)).size).toBe(625);
    for (const [x, y] of goals)
      expect(Math.max(Math.abs(x - 40), Math.abs(y - 40))).toBeLessThanOrEqual(12);
  });

  it("counts a unit named twice in one command once", () => {
    const sim = makeSim(SPEED_90, 20);
    const [second, first] = [unit(sim, 0, 0), unit(sim, 1, 0)];
    order(sim, { type: "move", unitIds: [first, first, second], x: 10, y: 10 });
    sim.step();
    const { destX, destY } = sim.world.store;
    expect([destX[first], destY[first]]).toEqual([10, 10]);
    expect([destX[second], destY[second]]).not.toEqual([10, 10]);
  });
});
