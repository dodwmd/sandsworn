import { beforeAll, describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { updatePower } from "../../src/sim/power";
import type { Sim } from "../../src/sim/tick";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromInit, createSimFromLevel } from "../../src/worker/simFactory";
import {
  requireLevel,
  spawnShipped,
  withoutStartingStructures,
  withoutWyrms,
} from "../unit/support/shippedData";
import { sendHarvestersToWork } from "../unit/support/harvestOrders";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const shipped = requireLevel(data, "level-01");
const SEEDS = [42, 7, 1];
const PLAYER = 0;
const FIRST_RELEASE_TICKS = 1000;
const HARVESTER = defs.unit("harvester")?.index ?? -1;
const REFINERY = defs.structure("refinery")?.index ?? -1;
const FACTIONS = ["meridian", "tessarine"];

function newGame(seed: number): Sim {
  const sim = createSimFromInit({ type: "init", level: shipped.id, factions: FACTIONS, seed });
  sendHarvestersToWork(sim, shipped, defs, PLAYER);
  return sim;
}

function ownHarvesters(sim: Sim): number {
  const { store } = sim.world;
  return [...store.alive()].filter(
    (id) => store.def[id] === HARVESTER && store.owner[id] === PLAYER,
  ).length;
}

interface FirstRelease {
  readonly deliveredAt: number;
  readonly devouredBefore: number;
  readonly harvestersAtDelivery: number;
  readonly suppliesGain: number;
}

function runUntilFirstDelivery(seed: number): FirstRelease {
  const sim = newGame(seed);
  const start = buildHud(sim.world, PLAYER).supplies;
  let devoured = 0;
  for (let tick = 0; tick < FIRST_RELEASE_TICKS; tick++) {
    devoured += sim.step().filter((event) => event.type === "unitDevoured").length;
    const supplies = buildHud(sim.world, PLAYER).supplies;
    if (supplies > start) {
      return {
        deliveredAt: tick,
        devouredBefore: devoured,
        harvestersAtDelivery: ownHarvesters(sim),
        suppliesGain: supplies - start,
      };
    }
  }
  throw new Error(`seed ${String(seed)}: no delivery in ${String(FIRST_RELEASE_TICKS)} ticks`);
}

describe("level-01 first release with its wyrms on", () => {
  describe.each(SEEDS)("seed %i", (seed) => {
    let release: FirstRelease;

    beforeAll(() => {
      release = runUntilFirstDelivery(seed);
    });

    it("the starting harvesters deliver and supplies rise", () => {
      expect(release.suppliesGain).toBeGreaterThan(0);
    });

    it("no harvester is eaten before its first delivery", () => {
      expect(release.devouredBefore).toBe(0);
      expect(release.harvestersAtDelivery).toBe(2);
    });
  });

  it("starts the player with a refinery and enough power for it", () => {
    const sim = newGame(SEEDS[0]);
    const { store } = sim.world;
    const owned = [...store.alive()].filter(
      (id) => store.kind[id] === EntityKind.structure && store.owner[id] === PLAYER,
    );
    expect(owned.map((id) => store.def[id])).toContain(REFINERY);
    updatePower(sim.world, defs);
    const seat = sim.world.players[PLAYER];
    expect(seat.powerProduced).toBeGreaterThanOrEqual(seat.powerUsed);
  });

  it("pays nothing without the starting structures", () => {
    const level = withoutStartingStructures(shipped);
    const sim = createSimFromLevel(
      { type: "init", level: level.id, factions: FACTIONS, seed: SEEDS[0] },
      level,
    );
    sendHarvestersToWork(sim, level, defs, PLAYER);
    const start = buildHud(sim.world, PLAYER).supplies;
    for (let tick = 0; tick < FIRST_RELEASE_TICKS; tick++) sim.step();
    expect(buildHud(sim.world, PLAYER).supplies).toBe(start);
  });
});

describe("a unit that keeps moving outruns a hunting sandwyrm", () => {
  const DISTANCE = 3;
  const RUN_TICKS = 700;
  const FLEE_TO = { x: 50, y: 70 };
  const start = { x: 50, y: 40 };

  function flee(unitId: string): { alive: boolean; gap: number } {
    const level = withoutStartingStructures({
      ...withoutWyrms(shipped),
      startingUnits: { player: [], enemy: [] },
    });
    const sim = createSimFromLevel(
      { type: "init", level: level.id, factions: FACTIONS, seed: SEEDS[0] },
      level,
    );
    const runner = spawnShipped(sim, defs, unitId, { owner: PLAYER, ...start });
    const wyrm = spawnShipped(sim, defs, "sandwyrm", {
      owner: -1,
      x: start.x,
      y: start.y - DISTANCE,
    });
    sim.submit({ type: "move", unitIds: [runner], x: FLEE_TO.x, y: FLEE_TO.y }, PLAYER);
    for (let tick = 0; tick < RUN_TICKS; tick++) sim.step();
    const { store } = sim.world;
    return {
      alive: [...store.alive()].includes(runner),
      gap: toInt(store.y[runner]) - toInt(store.y[wyrm]),
    };
  }

  it.each(["meridian-rampart-guard", "infantry", "harvester", "medium-tank"])("%s", (unitId) => {
    const result = flee(unitId);
    expect(result.alive).toBe(true);
    expect(result.gap).toBeGreaterThan(DISTANCE);
  });
});
