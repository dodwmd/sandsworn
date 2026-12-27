import { describe, expect, it } from "vitest";
import { Stepping } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { isTargetable } from "../../src/sim/wyrmPrey";
import {
  DEFS,
  liftRig,
  spawn,
  spawnWyrm,
  stepTimes,
  tilesWithRockAt,
  vibrationRig,
} from "./support/lifterFixture";

interface Scene {
  sim: Sim;
  lifter: number;
  tank: number;
}

function carryingScene(rocks: readonly (readonly [number, number])[] = []): Scene {
  const sim = liftRig(tilesWithRockAt(rocks));
  const lifter = spawn(sim, DEFS.lifter, 8, 5);
  const tank = spawn(sim, DEFS.tank, 8, 5);
  sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
  sim.step();
  return { sim, lifter, tank };
}

function devouredIds(sim: Sim, ticks: number): number[] {
  return stepTimes(sim, ticks).flatMap((event) =>
    event.type === "unitDevoured" ? [event.id] : [],
  );
}

describe("a carried unit", () => {
  it("is not targetable by wyrms and becomes targetable again when set down", () => {
    const { sim, lifter, tank } = carryingScene();
    expect(isTargetable(sim.world, tank)).toBe(false);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 8, y: 5 }, 0);
    sim.step();
    expect(isTargetable(sim.world, tank)).toBe(true);
  });

  it("emits no vibration even if it was moving when lifted", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 4, 4);
    const tank = spawn(sim, DEFS.tank, 4, 4);
    sim.submit({ type: "move", unitIds: [tank], x: 4, y: 9 }, 0);
    sim.step();
    expect(sim.world.vibration.strongest().value).toBeGreaterThan(0);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 40);
    expect(sim.world.vibration.strongest().value).toBe(0);
  });

  it("is skipped by the vibration emitter by itself, whatever its stepping state", () => {
    const sim = vibrationRig();
    const carrier = spawn(sim, DEFS.lifter, 1, 1);
    const tank = spawn(sim, DEFS.tank, 4, 4);
    sim.world.store.stepping[tank] = Stepping.Moving;
    sim.step();
    expect(sim.world.vibration.strongest().value).toBeGreaterThan(0);
    expect(carrier).toBe(0);
    sim.world.store.carriedBy[tank] = carrier;
    stepTimes(sim, 40);
    expect(sim.world.vibration.strongest().value).toBe(0);
  });

  it("is not devoured on sand while carried", () => {
    const { sim, tank } = carryingScene();
    spawnWyrm(sim, 9, 5);
    expect(devouredIds(sim, 3)).toEqual([]);
    expect(sim.world.store.isAlive(tank)).toBe(true);
  });

  it("is devoured once set down on sand next to the wyrm", () => {
    const { sim, lifter, tank } = carryingScene();
    spawnWyrm(sim, 9, 5);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 9, y: 5 }, 0);
    expect(devouredIds(sim, 3)).toEqual([tank]);
  });

  it("survives next to the wyrm when set down on rock", () => {
    const { sim, lifter, tank } = carryingScene([[9, 5]]);
    spawnWyrm(sim, 9, 6);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 9, y: 5 }, 0);
    expect(devouredIds(sim, 6)).toEqual([]);
    expect(sim.world.store.isAlive(tank)).toBe(true);
  });
});
