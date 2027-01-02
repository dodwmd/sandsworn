import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { EntityKind, createDefLookup } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { createLevelWorld } from "../../src/sim/levelWorld";
import { speedOfUnit } from "../../src/sim/speedLookup";
import { Sim } from "../../src/sim/tick";
import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { requireLevel } from "./support/shippedData";
import { spawnEntity, type World } from "../../src/sim/world";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = requireLevel(data, "level-01");
const SCOUT = defs.unit("scout-buggy")?.index ?? -1;
const SPEEDS = defSpeedTable(data, defs);
const TICKS = 20;
const MERIDIAN_SEAT = 0;
const TESSARINE_SEAT = 1;
const UNOWNED = -1;

function rig(): Sim {
  const world = createLevelWorld(data, level, { seed: 1, factions: ["meridian", "tessarine"] });
  const sim = new Sim(world);
  installGameSystems(sim, data, level);
  return sim;
}

function scoutAt(world: World, owner: number, tileY: number): number {
  const y = fromInt(tileY);
  return spawnEntity(world, { def: SCOUT, kind: EntityKind.unit, owner, x: 0, y, hp: 100 });
}

describe("faction unitSpeed modifier", () => {
  it("scales a unit's speed by its owner's faction", () => {
    const { world } = rig();
    const meridian = scoutAt(world, MERIDIAN_SEAT, 0);
    const tessarine = scoutAt(world, TESSARINE_SEAT, 1);
    const base = SPEEDS[SCOUT];
    expect(speedOfUnit(world, SPEEDS, meridian)).toBe(Math.floor((base * 850) / 1000));
    expect(speedOfUnit(world, SPEEDS, tessarine)).toBe(Math.floor((base * 1250) / 1000));
  });

  it("leaves unowned units at the base speed", () => {
    const { world } = rig();
    const wyrm = scoutAt(world, UNOWNED, 0);
    expect(speedOfUnit(world, SPEEDS, wyrm)).toBe(SPEEDS[SCOUT]);
  });

  it("moves a Tessarine unit further per tick than the same Meridian unit", () => {
    const sim = rig();
    const meridian = scoutAt(sim.world, MERIDIAN_SEAT, 0);
    const tessarine = scoutAt(sim.world, TESSARINE_SEAT, 1);
    sim.submit({ type: "move", unitIds: [meridian], x: 60, y: 0 }, MERIDIAN_SEAT);
    sim.submit({ type: "move", unitIds: [tessarine], x: 60, y: 1 }, TESSARINE_SEAT);
    for (let tick = 0; tick < TICKS; tick++) sim.step();
    const { x } = sim.world.store;
    expect(x[tessarine]).toBeGreaterThan(x[meridian]);
    expect(x[meridian]).toBeGreaterThan(0);
  });
});
