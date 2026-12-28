import { describe, expect, it } from "vitest";
import { installGameSystems } from "../../src/sim/gameSystems";
import { HarvestState } from "../../src/sim/harvestState";
import { Sim } from "../../src/sim/tick";
import { createWorld, type Player } from "../../src/sim/world";
import { data, defs } from "./support/combatFixture";
import { requireLevel, spawnShipped } from "./support/shippedData";

const PLAYERS: Player[] = [
  { id: 0, factionId: "meridian", supplies: 5000, powerProduced: 0, powerUsed: 0, isAI: false },
];
const LOAD = 10;
const SHORTFALL = 5;
const CREDITS_PER_UNIT = data.structures.get("refinery")?.refine?.creditsPerUnit ?? 0;

function newSim(): Sim {
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players: PLAYERS }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  return sim;
}

function place(sim: Sim, id: string, owner: number, at: { x: number; y: number }): number {
  return spawnShipped(sim, defs, id, { owner, ...at });
}

function unloadingHarvester(sim: Sim, refinery: number, at: { x: number; y: number }): number {
  const harvester = place(sim, "harvester", 0, at);
  const { store } = sim.world;
  store.state[harvester] = HarvestState.Unloading;
  store.cargo[harvester] = LOAD;
  store.targetId[harvester] = refinery;
  store.refineryGen[harvester] = store.gen[refinery];
  return harvester;
}

describe("the economy in the canonical system order", () => {
  it("pays income that production can spend on the same tick (economy before production)", () => {
    const sim = newSim();
    place(sim, "yard", 0, { x: 1, y: 1 });
    place(sim, "power", 0, { x: 5, y: 1 });
    const barracks = place(sim, "barracks", 0, { x: 8, y: 1 });
    const refinery = place(sim, "refinery", 0, { x: 10, y: 10 });
    sim.submit({ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }, 0);
    sim.step();
    const [item] = sim.world.production.items;
    sim.world.players[0].supplies = 0;
    item.progress = item.total - item.buildSpeed;
    item.spent = item.cost - SHORTFALL;
    unloadingHarvester(sim, refinery, { x: 13, y: 10 });
    sim.step();
    expect(item.progress).toBe(item.total);
    expect(sim.world.players[0].supplies).toBe(LOAD * CREDITS_PER_UNIT - SHORTFALL);
  });

  it("does not unload a harvester a wyrm devoured this tick (economy after wyrms)", () => {
    const sim = newSim();
    const refinery = place(sim, "refinery", 0, { x: 11, y: 12 });
    const harvester = unloadingHarvester(sim, refinery, { x: 10, y: 11 });
    const wyrm = place(sim, "sandwyrm", 0, { x: 10, y: 10 });
    sim.world.store.owner[wyrm] = -1;
    sim.world.players[0].supplies = 0;
    const events = sim.step();
    expect(events).toContainEqual(
      expect.objectContaining({ type: "unitDevoured", id: harvester, owner: 0 }),
    );
    expect(sim.world.players[0].supplies).toBe(0);
  });
});
