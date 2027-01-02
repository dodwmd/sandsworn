import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LevelDef } from "../../src/data/schema";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import { HarvestState } from "../../src/sim/harvestState";
import type { Sim } from "../../src/sim/tick";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, withoutStartingStructures, withoutWyrms } from "../unit/support/shippedData";
import { sendHarvestersToWork, stepUntilPaid } from "../unit/support/harvestOrders";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const shipped = requireLevel(data, "level-01");
const PLAYER = 0;
const ENEMY = 1;
const DELIVERY_TICKS = 1000;
const TICKS = 300;
const HARVESTER = defs.unit("harvester")?.index ?? -1;

function newGame(level: LevelDef, seed: number): Sim {
  return createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed },
    level,
  );
}

function harvestersOf(sim: Sim, owner: number): number[] {
  const { store } = sim.world;
  return [...store.alive()].filter(
    (id) => store.def[id] === HARVESTER && store.owner[id] === owner,
  );
}

function stepStates(sim: Sim, ids: number[]): number[] {
  sim.step();
  return ids.map((id) => sim.world.store.state[id]);
}

function run(sim: Sim, ticks: number): Sim {
  for (let tick = 0; tick < ticks; tick++) sim.step();
  return sim;
}

describe("level-01 economy through the shipped game factory", () => {
  const quiet = withoutWyrms(shipped);

  it("leaves the starting harvesters idle and puts only the enemy seat's to work on the first tick", () => {
    const sim = newGame(quiet, 42);
    const own = harvestersOf(sim, PLAYER);
    const enemy = harvestersOf(sim, ENEMY);
    expect(own).toHaveLength(2);
    expect(enemy).toHaveLength(2);
    const idle = [HarvestState.Idle, HarvestState.Idle];
    expect(own.map((id) => sim.world.store.state[id])).toEqual(idle);
    expect(enemy.map((id) => sim.world.store.state[id])).toEqual(idle);
    expect(stepStates(sim, own)).toEqual(idle);
    expect(stepStates(sim, enemy)).not.toContain(HarvestState.Idle);
  });

  it("raises the player's supplies when ordered harvesters deliver to the level's starting refinery", () => {
    const sim = newGame(quiet, 42);
    sendHarvestersToWork(sim, quiet, defs, PLAYER);
    const before = buildHud(sim.world, PLAYER).supplies;
    stepUntilPaid(sim, PLAYER, DELIVERY_TICKS);
    expect(buildHud(sim.world, PLAYER).supplies).toBeGreaterThan(before);
  });

  it("is deterministic for the same seed", () => {
    expect(hashWorld(run(newGame(quiet, 42), TICKS).world)).toBe(
      hashWorld(run(newGame(quiet, 42), TICKS).world),
    );
  });

  it("does not pay a player whose refinery is missing", () => {
    const bare = withoutStartingStructures(quiet);
    const sim = newGame(bare, 42);
    sendHarvestersToWork(sim, bare, defs, PLAYER);
    const before = buildHud(sim.world, PLAYER).supplies;
    run(sim, DELIVERY_TICKS);
    expect(buildHud(sim.world, PLAYER).supplies).toBe(before);
  });
});

describe("level-01 economy with its wyrms", () => {
  it("leaves no surviving ordered player harvester resting while the wyrms hunt", () => {
    const sim = newGame(shipped, 42);
    sendHarvestersToWork(sim, shipped, defs, PLAYER);
    run(sim, TICKS);
    const survivors = harvestersOf(sim, PLAYER);
    expect(survivors.length).toBeGreaterThan(0);
    const states = survivors.map((id) => sim.world.store.state[id]);
    expect(states).not.toContain(HarvestState.Idle);
  });
});
