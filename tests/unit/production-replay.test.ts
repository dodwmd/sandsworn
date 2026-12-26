import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { loadRules } from "../../src/data/rules";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import rulesJson from "../../src/data/rules.json";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { installProduction } from "../../src/sim/production";
import type { Sim } from "../../src/sim/tick";
import { Sim as SimClass } from "../../src/sim/tick";
import { createWorld, spawnEntity } from "../../src/sim/world";
import {
  addSlab,
  addStructure,
  itemsOf,
  makeProduction,
  queueStructure,
  queueUnit,
  send,
  stepAll,
} from "./support/productionFixture";

function digest(sim: Sim): string {
  const { alive, def, owner, x, y, hp } = sim.snapshot();
  return JSON.stringify({
    tick: sim.world.tick,
    entities: [alive, def, owner, x, y, hp].map((column) => Array.from(column)),
    players: sim.world.players,
    items: sim.world.production.items,
    rally: [...sim.world.production.rally],
  });
}

function scenarioSim(): Sim {
  const sim = makeProduction();
  addStructure(sim, "yard", 0, [0, 0]);
  addStructure(sim, "yard", 1, [20, 20]);
  addSlab(sim, { x: 6, y: 6, w: 8, h: 8 });
  return sim;
}

function playScenario(extraCancel: boolean): Sim {
  const sim = scenarioSim();
  queueStructure(sim, "plant");
  queueStructure(sim, "plant", 1);
  stepAll(sim, 10);
  send(sim, { type: "placeStructure", player: 0, structureId: "plant", x: 6, y: 6 });
  queueStructure(sim, "works");
  stepAll(sim, 25);
  send(sim, { type: "placeStructure", player: 0, structureId: "works", x: 9, y: 6 });
  const works = [...sim.world.store.alive()].at(-1) ?? 0;
  queueUnit(sim, works, "grunt");
  queueUnit(sim, works, "hauler");
  send(sim, { type: "setRally", producerId: works, x: 20, y: 12 });
  if (extraCancel) send(sim, { type: "cancelQueue", player: 0, itemId: itemsOf(sim)[0].id });
  stepAll(sim, 40);
  return sim;
}

function replayLog(live: Sim): Sim {
  const replay = scenarioSim();
  const log = live.log;
  for (let tick = 0; tick < live.world.tick; tick++) {
    for (const entry of log.filter((logged) => logged.tick === tick)) {
      replay.submit(entry.command, entry.player);
    }
    replay.step();
  }
  return replay;
}

function runScenario(extraCancel: boolean): string {
  return digest(playScenario(extraCancel));
}

describe("production determinism", () => {
  it("replays a scripted scenario to an identical state", () => {
    expect(runScenario(false)).toBe(runScenario(false));
  });

  it("replays the command log of a run to the same world hash", () => {
    const live = playScenario(true);
    expect(hashWorld(replayLog(live).world)).toBe(hashWorld(live.world));
    expect(live.world.production.rally.size).toBe(1);
  });

  it("changes the world hash when the script changes", () => {
    expect(hashWorld(playScenario(true).world)).not.toBe(hashWorld(playScenario(false).world));
  });

  it("changes the state when the script changes", () => {
    expect(runScenario(true)).not.toBe(runScenario(false));
  });
});

describe("production with the shipped data", () => {
  const data = loadGameData({ factions, structures, units, levels: [levels], story });
  const rules = loadRules(rulesJson);

  function shippedSim(): Sim {
    const players = ["meridian", "tessarine"].map((factionId, id) => ({
      id,
      factionId,
      supplies: 5000,
      powerProduced: 0,
      powerUsed: 0,
      isAI: id === 1,
    }));
    const sim = new SimClass(createWorld({ width: 32, height: 32, seed: 1, players }));
    installProduction(sim, createDefLookup(data), rules);
    return sim;
  }

  it("builds a power plant at the data build time and cost", () => {
    const sim = shippedSim();
    const lookup = createDefLookup(data);
    const yard = lookup.structure("yard");
    const power = data.structures.get("power");
    if (!yard || !power) throw new Error("data");
    spawnEntity(sim.world, {
      def: yard.index,
      kind: EntityKind.structure,
      owner: 0,
      x: fromInt(1),
      y: fromInt(1),
      hp: 1,
    });
    queueStructure(sim, "power");
    const ticks = Math.ceil((power.buildTime * 1000) / 950);
    stepAll(sim, ticks - 1);
    expect(itemsOf(sim)[0].ready).toBe(true);
    expect(sim.world.players[0].supplies).toBe(5000 - power.cost);
  });

  it("charges only whole supplies that progress has earned", () => {
    const sim = shippedSim();
    const yard = createDefLookup(data).structure("yard");
    if (!yard) throw new Error("data");
    const base = {
      def: yard.index,
      kind: EntityKind.structure,
      owner: 0,
      x: fromInt(1),
      y: fromInt(1),
      hp: 1,
    };
    spawnEntity(sim.world, base);
    queueStructure(sim, "power");
    expect(itemsOf(sim)[0].spent).toBe(0);
    stepAll(sim, 1);
    expect(itemsOf(sim)[0].spent).toBe(1);
  });

  it("rejects a Meridian queue of a Tessarine-only structure", () => {
    const sim = shippedSim();
    expect(queueStructure(sim, "tessarine-caravan-post")).toEqual(["notAllowed"]);
  });
});
