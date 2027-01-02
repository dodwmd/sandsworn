import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { DEFS, carryingScene, rejections, spawn } from "./support/lifterFixture";

describe("a command that names carried units", () => {
  it("drops the carried unit and commands the free ones", () => {
    const { sim, tank } = carryingScene();
    const first = spawn(sim, DEFS.tank, 2, 2);
    const second = spawn(sim, DEFS.tank, 3, 2);
    sim.submit({ type: "move", unitIds: [first, tank, second], x: 1, y: 6 }, 0);
    expect(rejections(sim.step())).toEqual([]);
    const { order } = sim.world.store;
    expect([order[first], order[second]]).toEqual([Order.Move, Order.Move]);
    expect(order[tank]).toBe(Order.Idle);
    expect(sim.log.at(-1)?.command).toMatchObject({ unitIds: [first, second] });
  });

  it("still rejects when every named unit is carried", () => {
    const { sim, tank } = carryingScene();
    sim.submit({ type: "stop", unitIds: [tank] }, 0);
    expect(rejections(sim.step())).toEqual(["invalidTarget"]);
  });

  it("keeps the carried unit out of an attack command as well", () => {
    const { sim, tank } = carryingScene();
    const free = spawn(sim, DEFS.tank, 2, 2);
    const enemy = spawn(sim, DEFS.grunt, 6, 6);
    sim.world.store.owner[enemy] = 1;
    sim.submit({ type: "attack", unitIds: [tank, free], targetId: enemy }, 0);
    expect(rejections(sim.step())).toEqual([]);
    expect(sim.world.store.order[free]).toBe(Order.Attack);
    expect(sim.world.store.order[tank]).toBe(Order.Idle);
  });
});
