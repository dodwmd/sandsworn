import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { makeSim, order, shippedSpeed, tile, unit } from "./support/orderFixture";
import type { Sim } from "../../src/sim/tick";

const INFANTRY = shippedSpeed("infantry");
const SPEED_90 = Math.floor((90 * 65536) / 1000);
const TICK_CAP = 15000;
const TOLERANCE = 15;

interface Crowd {
  readonly size: number;
  readonly width: number;
  readonly map: number;
  readonly target: number;
}

function spawn(sim: Sim, crowd: Crowd): number[] {
  return Array.from({ length: crowd.size }, (_, index) =>
    unit(sim, index % crowd.width, Math.floor(index / crowd.width)),
  );
}

function runUntilAllIdle(sim: Sim, ids: readonly number[]): number {
  sim.step();
  let ticks = 1;
  while (ticks < TICK_CAP && ids.some((id) => sim.world.store.order[id] !== Order.Idle)) {
    sim.step();
    ticks++;
  }
  return ticks;
}

function distance(sim: Sim, id: number, target: number): number {
  const [x, y] = tile(sim, id);
  return Math.max(Math.abs(x - target), Math.abs(y - target));
}

function crowdOutcome(speed: number, crowd: Crowd): { ticks: number; stragglers: number } {
  const sim = makeSim(speed, crowd.map);
  const ids = spawn(sim, crowd);
  order(sim, { type: "move", unitIds: ids, x: crowd.target, y: crowd.target });
  const ticks = runUntilAllIdle(sim, ids);
  const stragglers = ids.filter((id) => distance(sim, id, crowd.target) > TOLERANCE).length;
  return { ticks, stragglers };
}

const CROWDS: Crowd[] = [
  { size: 300, width: 20, map: 64, target: 50 },
  { size: 300, width: 40, map: 64, target: 50 },
  { size: 200, width: 20, map: 64, target: 50 },
  { size: 150, width: 20, map: 64, target: 50 },
  { size: 300, width: 20, map: 50, target: 40 },
];

describe("large groups at shipped speeds", () => {
  it("uses the shipped infantry speed", () => {
    expect(INFANTRY).toBe(Math.floor((60 * 65536) / 1000));
  });

  it.each(CROWDS)(
    "brings $size units ($width wide, map $map) at infantry speed to the target",
    (crowd) => {
      const { ticks, stragglers } = crowdOutcome(INFANTRY, crowd);
      expect(ticks).toBeLessThan(TICK_CAP);
      expect(stragglers).toBe(0);
    },
    60000,
  );

  it.each(CROWDS.slice(0, 2))(
    "brings $size units ($width wide) at speed 90 to the target",
    (crowd) => {
      const { ticks, stragglers } = crowdOutcome(SPEED_90, crowd);
      expect(ticks).toBeLessThan(TICK_CAP);
      expect(stragglers).toBe(0);
    },
    60000,
  );
});
