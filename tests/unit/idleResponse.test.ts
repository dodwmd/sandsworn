import { describe, expect, it } from "vitest";
import { toInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { newSim, place, stepFor } from "./support/idleRig";

const WINDOW_TICKS = 60;
const ENGAGE_TICKS = 100;
const ARTILLERY_GAP = 11;
const OUT_OF_ARTILLERY_REACH = 15;
const SCAN_TICKS = 20;
const RETURN_TICKS = 600;

describe("idle units respond to attackers that outrange them", () => {
  it("walks an idle tank into range of artillery shelling it from beyond tank range", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, { x: 20, y: 20 });
    const gun = place(sim, "artillery", 1, { x: 20 + ARTILLERY_GAP, y: 20 });
    const fullHp = sim.world.store.hp[gun];
    stepFor(sim, ENGAGE_TICKS);
    expect(sim.world.store.hp[gun]).toBeLessThan(fullHp);
    expect(toInt(sim.world.store.x[tank])).toBeGreaterThan(20);
  });

  it("walks the tank back to its post once the artillery is dead", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, { x: 20, y: 20 });
    const gun = place(sim, "artillery", 1, { x: 20 + ARTILLERY_GAP, y: 20 });
    sim.world.store.hp[gun] = 1;
    stepFor(sim, RETURN_TICKS);
    expect(sim.world.store.isAlive(gun)).toBe(false);
    expect(toInt(sim.world.store.x[tank])).toBe(20);
    expect(sim.world.store.order[tank]).toBe(Order.Idle);
  });

  it("does not drag a tank back to its post after the player moves it", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, { x: 20, y: 20 });
    const gun = place(sim, "artillery", 1, { x: 20 + ARTILLERY_GAP, y: 20 });
    sim.world.store.hp[gun] = 1;
    stepFor(sim, SCAN_TICKS);
    sim.submit({ type: "move", unitIds: [tank], x: 20, y: 40 }, 0);
    stepFor(sim, RETURN_TICKS);
    expect(toInt(sim.world.store.y[tank])).toBe(40);
  });

  it("leaves an idle tank of an AI seat to the AI's own commands", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 1, { x: 20, y: 20 });
    place(sim, "artillery", 0, { x: 20 + ARTILLERY_GAP, y: 20 });
    stepFor(sim, WINDOW_TICKS);
    expect(toInt(sim.world.store.x[tank])).toBe(20);
  });

  it("leaves a unit on hold where it stands", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, { x: 20, y: 20 });
    place(sim, "artillery", 1, { x: 20 + ARTILLERY_GAP, y: 20 });
    sim.submit({ type: "holdPosition", unitIds: [tank] }, 0);
    stepFor(sim, WINDOW_TICKS);
    expect(toInt(sim.world.store.x[tank])).toBe(20);
    expect(sim.world.store.order[tank]).toBe(Order.Hold);
  });

  it("does not move an idle tank for an enemy far outside the response range", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, { x: 5, y: 5 });
    place(sim, "artillery", 1, { x: 55, y: 55 });
    stepFor(sim, WINDOW_TICKS);
    expect(toInt(sim.world.store.x[tank])).toBe(5);
  });

  it("keeps an idle tank home while the artillery in sight cannot yet reach anything of its side", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, { x: 20, y: 20 });
    place(sim, "artillery", 1, { x: 20 + OUT_OF_ARTILLERY_REACH, y: 20 });
    stepFor(sim, SCAN_TICKS);
    expect(toInt(sim.world.store.x[tank])).toBe(20);
  });

  it("does not chase an unarmed enemy harvester", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, { x: 20, y: 20 });
    place(sim, "harvester", 1, { x: 26, y: 20 });
    stepFor(sim, WINDOW_TICKS);
    expect(sim.world.store.order[tank]).toBe(Order.Idle);
  });

  it("does not send an unarmed harvester after an enemy", () => {
    const sim = newSim();
    const harvester = place(sim, "harvester", 0, { x: 20, y: 20 });
    place(sim, "artillery", 1, { x: 30, y: 20 });
    stepFor(sim, WINDOW_TICKS);
    expect(sim.world.store.order[harvester]).not.toBe(Order.AttackMove);
  });
});
