import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { installEconomy } from "../../src/sim/economy";
import { economyTables } from "../../src/sim/economyTables";
import { flierLookup } from "../../src/sim/fliers";
import { footprintTable } from "../../src/sim/footprints";
import { hashWorld } from "../../src/sim/hash";
import { HarvestState } from "../../src/sim/harvestState";
import type { Sim } from "../../src/sim/tick";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const [{ x: FIELD_X, y: FIELD_Y }] = level.glintFields;
const CREDITS_PER_UNIT = data.structures.get("refinery")?.refine?.creditsPerUnit ?? 0;
const SPAWNS = [
  { x: 18, y: 78 },
  { x: 18, y: 82 },
  { x: 20, y: 78 },
  { x: 20, y: 82 },
];

interface Scene {
  sim: Sim;
  ids: number[];
  startSupplies: number;
  startGlint: number;
}

function totalGlint(sim: Sim): number {
  return sim.world.grid.glints.reduce((sum, amount) => sum + amount, 0);
}

function seedField(sim: Sim): void {
  const [field] = level.glintFields;
  const side = 2 * field.radius + 1;
  const perTile = Math.floor(field.amount / (side * side));
  for (let dy = -field.radius; dy <= field.radius; dy++) {
    for (let dx = -field.radius; dx <= field.radius; dx++) {
      sim.world.grid.setGlint(field.x + dx, field.y + dy, perTile);
    }
  }
}

function scene(harvesters: number): Scene {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
    level,
  );
  seedField(sim);
  installEconomy(sim, economyTables(data, defs), {
    footprints: footprintTable(data, defs),
    isFlier: flierLookup(defs),
  });
  spawnShipped(sim, defs, "refinery", { owner: 0, x: 22, y: 76 });
  const ids = SPAWNS.slice(0, harvesters).map((at) =>
    spawnShipped(sim, defs, "harvester", { owner: 0, ...at }),
  );
  sim.submit({ type: "harvest", unitIds: ids, x: FIELD_X, y: FIELD_Y }, 0);
  return {
    sim,
    ids,
    startSupplies: sim.world.players[0].supplies,
    startGlint: totalGlint(sim),
  };
}

function unloadsPerHarvester(setup: Scene, ticks: number): number[] {
  const { sim, ids } = setup;
  const { store } = sim.world;
  const counts = ids.map(() => 0);
  const cargo = ids.map(() => 0);
  for (let tick = 0; tick < ticks; tick++) {
    sim.step();
    ids.forEach((id, index) => {
      const unloading = store.state[id] === HarvestState.Unloading;
      if (unloading && store.cargo[id] < cargo[index] && cargo[index] > 0) counts[index]++;
      cargo[index] = store.cargo[id];
    });
  }
  return counts;
}

function tripsOf(unloads: number[]): number {
  return Math.min(...unloads);
}

function run(harvesters: number, ticks: number): { setup: Scene; unloads: number[] } {
  const setup = scene(harvesters);
  return { setup, unloads: unloadsPerHarvester(setup, ticks) };
}

describe("the economy on the shipped level-01 geometry", () => {
  const single = run(1, 900);
  const crowd = run(4, 900);

  it("one harvester mines the field next to the yard, carries the load to the refinery and is paid", () => {
    expect(single.setup.sim.world.players[0].supplies).toBeGreaterThan(single.setup.startSupplies);
    expect(tripsOf(single.unloads)).toBeGreaterThanOrEqual(3);
    const hud = buildHud(single.setup.sim.world, 0);
    expect(hud.supplies).toBe(single.setup.sim.world.players[0].supplies);
    expect(hud.supplies - hud.committed).toBeGreaterThan(single.setup.startSupplies);
  });

  it("four harvesters each unload repeatedly", () => {
    expect(crowd.unloads).toHaveLength(4);
    expect(tripsOf(crowd.unloads)).toBeGreaterThanOrEqual(2);
  });

  it("keeps mined glint equal to credited glint plus what the harvesters carry", () => {
    const { sim, ids, startGlint, startSupplies } = crowd.setup;
    const mined = startGlint - totalGlint(sim);
    const carried = ids.reduce((sum, id) => sum + sim.world.store.cargo[id], 0);
    const credited = (sim.world.players[0].supplies - startSupplies) / CREDITS_PER_UNIT;
    expect(mined).toBeGreaterThan(0);
    expect(mined).toBe(credited + carried);
  });

  it("gives the same world hash for the same inputs", () => {
    const first = run(2, 500);
    const second = run(2, 500);
    expect(hashWorld(second.setup.sim.world)).toBe(hashWorld(first.setup.sim.world));
  });
});
