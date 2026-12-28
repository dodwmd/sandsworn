import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { loadRules } from "../../src/data/rules";
import rulesJson from "../../src/data/rules.json";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import type { SimEvent } from "../../src/sim/world";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = requireLevel(data, "level-01");
const PLAYER = 0;
const SEED = 42;
const REFINERY_AT = { x: 22, y: 76 };
const HARVESTER = defs.unit("harvester")?.index ?? -1;
const CALL_TICK = loadRules(rulesJson).replacementHarvester.intervalTicks;
const EARNING_TICKS = 6500;
const DELIVERED_TICKS = CALL_TICK + 300;

interface Run {
  readonly sim: Sim;
  readonly events: SimEvent[];
  readonly harvestersBeforeCall: number;
  readonly hashAtDelivered: string;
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
  spawnShipped(sim, defs, "refinery", { owner: PLAYER, ...REFINERY_AT });
  const events: SimEvent[] = [];
  let harvestersBeforeCall = -1;
  let hashAtDelivered = "";
  while (sim.world.tick < ticks) {
    if (sim.world.tick === CALL_TICK) harvestersBeforeCall = harvestersOf(sim);
    events.push(...sim.step());
    if (sim.world.tick === DELIVERED_TICKS) hashAtDelivered = hashWorld(sim.world);
  }
  return { sim, events, harvestersBeforeCall, hashAtDelivered };
}

function delivered(events: readonly SimEvent[]): SimEvent[] {
  return events.filter((event) => event.type === "harvesterDelivered");
}

describe("replacement harvester on level-01 with its wyrms", () => {
  const hunted = play(level, EARNING_TICKS);

  it("has lost both starting harvesters to the wyrms before the first call", () => {
    expect(hunted.harvestersBeforeCall).toBe(0);
  });

  it("flies a replacement in and keeps the seat earning", () => {
    expect(delivered(hunted.events).length).toBeGreaterThan(0);
    expect(buildHud(hunted.sim.world, PLAYER).supplies).toBeGreaterThan(level.startingSupplies);
  });

  it("replays to the same hash", () => {
    const again = play(level, DELIVERED_TICKS);
    expect(again.hashAtDelivered).toBe(hunted.hashAtDelivered);
    expect(delivered(again.events)).toHaveLength(1);
  });

  it("flies nothing in when the wyrms leave the starting harvesters alone", () => {
    const quiet = play(withoutWyrms(level), CALL_TICK + 1);
    expect(quiet.harvestersBeforeCall).toBe(2);
    expect(delivered(quiet.events)).toHaveLength(0);
  });
});
