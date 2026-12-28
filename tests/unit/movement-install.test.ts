import { describe, expect, it } from "vitest";
import { NO_FLIERS } from "./support/noFliers";
import { installMovement } from "../../src/sim/movement";
import { Sim } from "../../src/sim/tick";
import { createWorld, spawnEntity, type Player } from "../../src/sim/world";
import { ONE } from "../../src/sim/fixed";

const MOVER_DEF = 2;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
];

function speedsFor(def: number): Int32Array {
  const speeds = new Int32Array(def + 1);
  speeds[def] = ONE;
  return speeds;
}

function installed(): Sim {
  const sim = new Sim(createWorld({ width: 6, height: 6, seed: 1, players }));
  installMovement(sim, speedsFor(MOVER_DEF), [], NO_FLIERS);
  return sim;
}

describe("installMovement", () => {
  it("registers one system and one command handler", () => {
    const sim = installed();
    expect([sim.systems.length, sim.handlers.length]).toEqual([1, 1]);
  });

  it("applies and logs a move command, then moves the unit", () => {
    const sim = installed();
    const id = spawnEntity(sim.world, { def: MOVER_DEF, kind: 1, owner: 0, x: 0, y: 0, hp: 1 });
    sim.submit({ type: "move", unitIds: [id], x: 3, y: 0 }, 0);
    const events = sim.step();
    expect(events).toEqual([]);
    expect(sim.log).toHaveLength(1);
    expect(sim.world.store.x[id]).toBeGreaterThan(0);
  });
});
