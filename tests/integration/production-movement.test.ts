import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import { loadGameData } from "../../src/data/loader";
import { loadRules } from "../../src/data/rules";
import rulesJson from "../../src/data/rules.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { footprintTable } from "../../src/sim/footprints";
import { installMovement } from "../../src/sim/movement";
import { installProduction } from "../../src/sim/production";
import { Sim } from "../../src/sim/tick";
import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { createWorld, spawnEntity } from "../../src/sim/world";

const data = loadGameData({ factions, structures, units, levels: [levels], story });
const defs = createDefLookup(data);
const rules = loadRules(rulesJson);
const GOAL = { x: 9, y: 12 };
const TICK_LIMIT = 600;

function buildSim(): Sim {
  const players = ["meridian", "tessarine"].map((factionId, id) => ({
    id,
    factionId,
    supplies: 5000,
    powerProduced: 0,
    powerUsed: 0,
    isAI: id === 1,
  }));
  const sim = new Sim(createWorld({ width: 24, height: 24, seed: 1, players }));
  installProduction(sim, defs, rules);
  installMovement(sim, defSpeedTable(data, defs), footprintTable(data, defs));
  for (const [id, x, y] of [
    ["yard", 1, 1],
    ["power", 5, 1],
    ["barracks", 8, 1],
  ] as const) {
    const entry = defs.structure(id);
    if (!entry) throw new Error(id);
    const at = { x: fromInt(x), y: fromInt(y) };
    spawnEntity(sim.world, {
      def: entry.index,
      kind: EntityKind.structure,
      owner: 0,
      hp: entry.def.hp,
      ...at,
    });
  }
  return sim;
}

function barracksId(sim: Sim): number {
  const index = defs.structure("barracks")?.index;
  return [...sim.world.store.alive()].find((id) => sim.world.store.def[id] === index) ?? -1;
}

function producedUnit(sim: Sim): number | undefined {
  const index = defs.unit("infantry")?.index;
  return [...sim.world.store.alive()].find((id) => sim.world.store.def[id] === index);
}

function play(): { sim: Sim; hashes: string[]; arrivedAt: number } {
  const sim = buildSim();
  const hashes: string[] = [];
  const barracks = barracksId(sim);
  sim.submit({ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }, 0);
  let ordered = false;
  let arrivedAt = -1;
  for (let tick = 0; tick < TICK_LIMIT && arrivedAt < 0; tick++) {
    const unit = producedUnit(sim);
    if (unit !== undefined && !ordered) {
      sim.submit({ type: "move", unitIds: [unit], ...GOAL }, 0);
      ordered = true;
    }
    sim.step();
    hashes.push(hashWorld(sim.world));
    if (unit !== undefined && reached(sim, unit)) arrivedAt = tick;
  }
  return { sim, hashes, arrivedAt };
}

function reached(sim: Sim, id: number): boolean {
  const { store } = sim.world;
  return toInt(store.x[id]) === GOAL.x && toInt(store.y[id]) === GOAL.y;
}

function replayOf(live: Sim, ticks: number): string[] {
  const sim = buildSim();
  const hashes: string[] = [];
  const log = live.log;
  for (let tick = 0; tick < ticks; tick++) {
    for (const entry of log.filter((logged) => logged.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    sim.step();
    hashes.push(hashWorld(sim.world));
  }
  return hashes;
}

describe("a produced unit given a move order", () => {
  it("spawns from the barracks queue, is ordered, and arrives on its goal tile", () => {
    const { sim, arrivedAt } = play();
    expect(arrivedAt).toBeGreaterThan(0);
    const unit = producedUnit(sim) ?? -1;
    expect(sim.world.store.order[unit]).toBe(0);
    expect(sim.log.map((entry) => entry.command.type)).toEqual(["queueUnit", "move"]);
  });

  it("replays from its command log to identical hashes every tick", () => {
    const { sim, hashes } = play();
    expect(replayOf(sim, hashes.length)).toEqual(hashes);
  });

  it("hashes differently from a run in which the unit is never ordered", () => {
    const live = play();
    const other = buildSim();
    const barracks = barracksId(other);
    other.submit({ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }, 0);
    Array.from(live.hashes, () => other.step());
    expect(hashWorld(other.world)).not.toBe(live.hashes.at(-1));
  });
});
