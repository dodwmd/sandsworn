import { describe, expect, it } from "vitest";
import type { SimEvent } from "../../src/sim/world";
import { WYRM, fixtureBehavior, rig, spawnPrey, spawnWyrm, type Rig } from "./support/wyrmFixture";

function devouredCount(events: readonly SimEvent[]): number {
  return events.filter((event) => event.type === "unitDevoured").length;
}

function clusteredRig(devourCooldown: number, preyCount: number): Rig {
  const result = rig(1, undefined, { ...fixtureBehavior, devourCooldown, roamRadius: 0 });
  spawnWyrm(result.sim, 5, 5);
  for (let i = 0; i < preyCount; i++) spawnPrey(result.sim, 5, 6);
  return result;
}

function devourTicks(result: Rig, ticks: number): number[] {
  const seen: number[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    if (devouredCount(result.sim.step()) > 0) seen.push(tick);
  }
  return seen;
}

describe("wyrm devour cooldown", () => {
  it("devours once from a clustered group, then submerges whatever the cooldown", () => {
    expect(devourTicks(clusteredRig(10, 8), 40)).toEqual([0]);
  });

  it("devours once from a clustered group even when the cooldown is one tick", () => {
    expect(devourTicks(clusteredRig(1, 5), 5)).toEqual([0]);
  });

  it("does not spend the cooldown when nothing is devoured", () => {
    const { sim } = rig(1, undefined, { ...fixtureBehavior, devourCooldown: 10, roamRadius: 0 });
    spawnWyrm(sim, 5, 5);
    for (let i = 0; i < 5; i++) sim.step();
    spawnPrey(sim, 5, 6);
    expect(devouredCount(sim.step())).toBe(1);
  });

  it("keeps the cooldown per wyrm", () => {
    const { sim } = rig(1, undefined, { ...fixtureBehavior, devourCooldown: 10 });
    spawnWyrm(sim, 2, 2);
    spawnWyrm(sim, 9, 9);
    for (const [x, y] of [
      [2, 3],
      [2, 3],
      [9, 8],
      [9, 8],
    ])
      spawnPrey(sim, x, y);
    expect(devouredCount(sim.step())).toBe(2);
    expect(devouredCount(sim.step())).toBe(0);
  });

  it("keeps hunting while the cooldown runs after it resurfaces", () => {
    const { sim, vibration } = clusteredRig(10, 3);
    for (let tick = 0; tick <= fixtureBehavior.submergeTicks; tick++) sim.step();
    const [wyrm] = [...sim.world.store.alive()].filter((id) => sim.world.store.def[id] === WYRM);
    vibration.emit(8, 11, 100);
    const before = sim.world.store.x[wyrm];
    sim.step();
    expect(sim.world.store.x[wyrm]).toBeLessThan(before);
  });
});
