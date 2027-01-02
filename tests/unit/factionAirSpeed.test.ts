import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { EntityKind, createDefLookup } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { createLevelWorld } from "../../src/sim/levelWorld";
import { attachCargo } from "../../src/sim/lift/liftCargo";
import { Sim } from "../../src/sim/tick";
import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { spawnEntity } from "../../src/sim/world";
import { requireLevel } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = requireLevel(data, "level-01");
const LIFTER = defs.unit("lifter")?.index ?? -1;
const CARGO = defs.unit("medium-tank")?.index ?? -1;
const BASE = defSpeedTable(data, defs)[LIFTER];
const FAR_TILE = 80;
const START_TILE = 2;
const ROW = 10;
const SEATS = [
  { seat: 0, house: "meridian", perMille: 850 },
  { seat: 1, house: "tessarine", perMille: 1250 },
] as const;

function rig(): Sim {
  const world = createLevelWorld(data, level, { seed: 1, factions: ["meridian", "tessarine"] });
  const sim = new Sim(world);
  installGameSystems(sim, data, level);
  return sim;
}

function spawn(sim: Sim, def: number, owner: number, tileX: number): number {
  const [x, y] = [fromInt(tileX), fromInt(ROW + owner)];
  return spawnEntity(sim.world, { def, kind: EntityKind.unit, owner, x, y, hp: 100 });
}

function distanceInOneTick(sim: Sim, id: number): number {
  const before = sim.world.store.x[id];
  sim.step();
  return sim.world.store.x[id] - before;
}

describe.each(SEATS)("the $house air unit speed", ({ seat, perMille }) => {
  const expected = Math.floor((BASE * perMille) / 1000);

  it("applies to a flier under a move order", () => {
    const sim = rig();
    const lifter = spawn(sim, LIFTER, seat, START_TILE);
    sim.submit({ type: "move", unitIds: [lifter], x: FAR_TILE, y: ROW + seat }, seat);
    expect(distanceInOneTick(sim, lifter)).toBe(expected);
  });

  it("applies to a lifter on its fetch leg", () => {
    const sim = rig();
    const lifter = spawn(sim, LIFTER, seat, START_TILE);
    const cargo = spawn(sim, CARGO, seat, FAR_TILE);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: cargo }, seat);
    expect(distanceInOneTick(sim, lifter)).toBe(expected);
  });

  it("applies to a lifter on its deliver leg", () => {
    const sim = rig();
    const lifter = spawn(sim, LIFTER, seat, START_TILE);
    attachCargo(sim.world, lifter, spawn(sim, CARGO, seat, START_TILE));
    sim.submit({ type: "liftDrop", lifterId: lifter, x: FAR_TILE, y: ROW + seat }, seat);
    expect(distanceInOneTick(sim, lifter)).toBe(expected);
  });
});
