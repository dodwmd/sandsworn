import { describe, expect, it } from "vitest";
import { toInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { despawnEntity } from "../../src/sim/world";
import { newSim, place, stepFor } from "./support/idleRig";

const WINDOW_TICKS = 60;
const SCAN_TICKS = 10;
const LONG_RUN_TICKS = 600;
const STRIDE_TICKS = 15;
const HOME = { x: 20, y: 20 };
const NEAR_GUN = { x: 28, y: 20 };
const FAR_GUN = { x: 31, y: 20 };

describe("idle response sees only what the seat can see", () => {
  it("does not move an idle tank for a shooter its seat cannot see", () => {
    const sim = newSim(false);
    const tank = place(sim, "medium-tank", 0, HOME);
    place(sim, "artillery", 1, FAR_GUN);
    stepFor(sim, WINDOW_TICKS);
    expect(toInt(sim.world.store.x[tank])).toBe(HOME.x);
    expect(sim.world.store.order[tank]).toBe(Order.Idle);
  });

  it("moves the same tank once a spotter reveals the shooter", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, HOME);
    place(sim, "artillery", 1, FAR_GUN);
    stepFor(sim, WINDOW_TICKS);
    expect(toInt(sim.world.store.x[tank])).toBeGreaterThan(HOME.x);
  });
});

describe("idle response keeps the player's queued orders", () => {
  it("lets a unit that is idle on a scan tick with a queued leg take that leg", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, HOME);
    place(sim, "artillery", 1, NEAR_GUN);
    stepFor(sim, SCAN_TICKS);
    const leg = { order: Order.Move, x: HOME.x, y: 50, targetId: -1, targetGen: 0 };
    sim.world.orderQueue.append(tank, leg);
    sim.step();
    expect(sim.world.store.order[tank]).toBe(Order.Move);
    expect(sim.world.store.destY[tank]).toBe(leg.y);
  });
});

describe("idle response targets", () => {
  it("answers the nearest foe, not the farthest", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, HOME);
    place(sim, "artillery", 1, FAR_GUN);
    place(sim, "artillery", 1, NEAR_GUN);
    stepFor(sim, 1);
    stepFor(sim, SCAN_TICKS);
    expect(Math.abs(sim.world.store.destX[tank] - NEAR_GUN.x)).toBeLessThan(
      Math.abs(sim.world.store.destX[tank] - FAR_GUN.x),
    );
  });

  it("does not chase a foe that a lifter carries", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, HOME);
    const gun = place(sim, "artillery", 1, FAR_GUN);
    sim.world.store.carriedBy[gun] = tank;
    stepFor(sim, WINDOW_TICKS);
    expect(sim.world.store.order[tank]).not.toBe(Order.AttackMove);
  });

  it("never chases a wyrm", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, HOME);
    const wyrm = place(sim, "sandwyrm", 1, NEAR_GUN);
    sim.world.store.owner[wyrm] = -1;
    for (let tick = 0; tick < WINDOW_TICKS; tick++) {
      sim.step();
      expect(sim.world.store.order[tank]).not.toBe(Order.AttackMove);
    }
  });
});

describe("idle response posts", () => {
  it("does not walk a tank back after the player stops it", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, HOME);
    const gun = place(sim, "artillery", 1, FAR_GUN);
    sim.world.store.hp[gun] = 1;
    stepFor(sim, SCAN_TICKS + STRIDE_TICKS);
    sim.submit({ type: "stop", unitIds: [tank] }, 0);
    stepFor(sim, LONG_RUN_TICKS);
    expect(toInt(sim.world.store.x[tank])).toBeGreaterThan(HOME.x);
  });

  it("forgets the post of a tank whose id a new unit reuses", () => {
    const sim = newSim();
    const tank = place(sim, "medium-tank", 0, HOME);
    const gun = place(sim, "artillery", 1, FAR_GUN);
    stepFor(sim, SCAN_TICKS + 1);
    despawnEntity(sim.world, gun);
    despawnEntity(sim.world, tank);
    const reborn = place(sim, "medium-tank", 0, { x: 40, y: 40 });
    expect(reborn).toBe(tank);
    stepFor(sim, LONG_RUN_TICKS);
    expect(toInt(sim.world.store.x[reborn])).toBe(40);
  });
});
