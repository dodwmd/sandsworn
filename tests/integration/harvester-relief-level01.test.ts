import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { loadRules } from "../../src/data/rules";
import rulesJson from "../../src/data/rules.json";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = requireLevel(data, "level-01");
const PLAYER = 0;
const SEED = 20;
const HARVESTER = defs.unit("harvester")?.index ?? -1;
const CALL_INTERVAL = loadRules(rulesJson).replacementHarvester.intervalTicks;
const FLIGHT_MARGIN = 600;
const DELIVERED_BY = 4600;
const EARNING_TICKS = 7000;

interface Run {
  readonly sim: Sim;
  readonly lostTick: number;
  readonly deliveredTick: number;
  readonly suppliesAtDelivery: number;
  readonly hashAtDeliveredBy: string;
}

function harvestersOf(sim: Sim): number {
  const { store } = sim.world;
  return [...store.alive()].filter(
    (id) => store.def[id] === HARVESTER && store.owner[id] === PLAYER,
  ).length;
}

function play(from: typeof level, ticks: number): Run {
  const sim = createSimFromLevel(
    { type: "init", level: from.id, factions: ["meridian", "tessarine"], seed: SEED },
    from,
  );
  const run = { lostTick: -1, deliveredTick: -1, suppliesAtDelivery: 0, hashAtDeliveredBy: "" };
  while (sim.world.tick < ticks) {
    const events = sim.step();
    const { tick } = sim.world;
    if (run.lostTick < 0 && harvestersOf(sim) === 0) run.lostTick = tick;
    if (run.deliveredTick < 0 && events.some((event) => event.type === "harvesterDelivered")) {
      run.deliveredTick = tick;
      run.suppliesAtDelivery = buildHud(sim.world, PLAYER).supplies;
    }
    if (tick === DELIVERED_BY) run.hashAtDeliveredBy = hashWorld(sim.world);
  }
  return { sim, ...run };
}

describe("replacement harvester on level-01 with its wyrms", () => {
  const hunted = play(level, EARNING_TICKS);
  const again = play(level, DELIVERED_BY);
  const quiet = play(withoutWyrms(level), DELIVERED_BY);

  it("loses both starting harvesters to the wyrms", () => {
    expect(hunted.lostTick).toBeGreaterThan(0);
  });

  it("flies a replacement in at the next call after the loss", () => {
    expect(hunted.deliveredTick).toBeGreaterThan(hunted.lostTick);
    expect(hunted.deliveredTick - hunted.lostTick).toBeLessThanOrEqual(
      CALL_INTERVAL + FLIGHT_MARGIN,
    );
    expect(hunted.deliveredTick).toBeLessThanOrEqual(DELIVERED_BY);
  });

  it("keeps the seat earning from the replacements", () => {
    expect(buildHud(hunted.sim.world, PLAYER).supplies).toBeGreaterThan(hunted.suppliesAtDelivery);
  });

  it("replays to the same hash", () => {
    expect(again.hashAtDeliveredBy).toBe(hunted.hashAtDeliveredBy);
  });

  it("flies nothing in when the wyrms leave the starting harvesters alone", () => {
    expect(harvestersOf(quiet.sim)).toBe(2);
    expect(quiet.deliveredTick).toBe(-1);
  });
});
