import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { Stepping } from "../../src/sim/orderState";
import { Sim } from "../../src/sim/tick";
import { installVibration } from "../../src/sim/wyrm/vibrationEmitter";
import { createWorld } from "../../src/sim/world";
import { wyrmTable } from "../../src/sim/wyrm/wyrmParams";
import {
  FLYER,
  SIZE,
  source,
  spawnHut,
  spawnPrey,
  spawnWyrm,
  tilesWith,
} from "./support/wyrmFixture";

const STRENGTH = 7;
const AT = { x: 5, y: 2 };

function emitterSim(tiles = tilesWith([])): Sim {
  const world = createWorld({ width: SIZE, height: SIZE, seed: 1, players: [], tiles });
  const sim = new Sim(world);
  installVibration(sim, wyrmTable(source), STRENGTH);
  return sim;
}

function moving(sim: Sim, id: number): number {
  sim.world.store.stepping[id] = Stepping.Moving;
  return id;
}

function total(sim: Sim): number {
  return sim.world.vibration.cells.reduce((sum, cell) => sum + cell, 0);
}

describe("vibration emitter", () => {
  it("installs one system and no handler", () => {
    const sim = emitterSim();
    expect([sim.systems.length, sim.handlers.length]).toEqual([1, 0]);
  });

  it("emits at the tile of a moving ground unit and fades with distance", () => {
    const sim = emitterSim();
    moving(sim, spawnPrey(sim, AT.x, AT.y));
    sim.step();
    const { vibration } = sim.world;
    expect(vibration.at(AT.x, AT.y)).toBe(STRENGTH);
    expect(vibration.at(AT.y, AT.x)).toBeLessThan(STRENGTH);
    expect(vibration.at(AT.x + 1, AT.y)).toBe(STRENGTH - 1);
    expect(vibration.at(AT.x, AT.y + 1)).toBe(STRENGTH - 1);
  });

  it("stays silent for a unit that is standing still", () => {
    const sim = emitterSim();
    spawnPrey(sim, 5, 5);
    sim.step();
    expect(total(sim)).toBe(0);
  });

  it("stays silent on rock and on slab", () => {
    const sim = emitterSim(tilesWith([[3, 3]]));
    moving(sim, spawnPrey(sim, 3, 3));
    sim.world.grid.setSlab(8, 8, true);
    moving(sim, spawnPrey(sim, 8, 8));
    sim.step();
    expect(total(sim)).toBe(0);
  });

  it.each([
    ["an air unit", (sim: Sim) => spawnPrey(sim, 5, 5, FLYER)],
    ["a wyrm", (sim: Sim) => spawnWyrm(sim, 5, 5)],
    ["a structure", (sim: Sim) => spawnHut(sim, 5, 5)],
  ])("stays silent for %s", (_label, spawn) => {
    const sim = emitterSim();
    moving(sim, spawn(sim));
    sim.step();
    expect(total(sim)).toBe(0);
  });

  it("uses the tile the unit stands in", () => {
    const sim = emitterSim();
    const id = moving(sim, spawnPrey(sim, 5, 5));
    sim.world.store.x[id] = fromInt(6) - 1;
    sim.world.store.y[id] = fromInt(3) - 1;
    sim.step();
    expect(sim.world.vibration.at(5, 2)).toBe(STRENGTH);
  });

  it("decays by one each tick once the unit stops, before the next emission", () => {
    const sim = emitterSim();
    const id = moving(sim, spawnPrey(sim, AT.x, AT.y));
    sim.step();
    sim.world.store.stepping[id] = Stepping.Idle;
    sim.step();
    expect(sim.world.vibration.at(AT.x, AT.y)).toBe(STRENGTH - 1);
    sim.step();
    expect(sim.world.vibration.at(AT.x, AT.y)).toBe(STRENGTH - 2);
  });

  it("adds the emission of several movers", () => {
    const sim = emitterSim();
    moving(sim, spawnPrey(sim, AT.x, AT.y));
    moving(sim, spawnPrey(sim, AT.x, AT.y));
    sim.step();
    expect(sim.world.vibration.at(AT.x, AT.y)).toBe(2 * STRENGTH);
  });

  it("makes the world hash depend on what was emitted", () => {
    const quiet = emitterSim();
    const loud = emitterSim();
    spawnPrey(quiet, 5, 5);
    moving(loud, spawnPrey(loud, 5, 5));
    quiet.step();
    loud.step();
    expect(hashWorld(loud.world)).not.toBe(hashWorld(quiet.world));
  });

  it("keeps the same seed and the same moves on the same hash", () => {
    const hashes = [0, 1].map(() => {
      const sim = emitterSim();
      moving(sim, spawnPrey(sim, 4, 4));
      for (let i = 0; i < 6; i++) sim.step();
      return hashWorld(sim.world);
    });
    expect(hashes[0]).toBe(hashes[1]);
  });
});
