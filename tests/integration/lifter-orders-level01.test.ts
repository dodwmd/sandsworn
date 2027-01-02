import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createRejectNotice } from "../../src/game/rejectNotice";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { spawnEntity, type SimEvent } from "../../src/sim/world";
import {
  contextOrder,
  liftDropOrder,
  selectedUnitFromDef,
  type SelectedUnit,
  type ClickTarget,
  type UnitCommand,
} from "../../src/ui/commands";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, withoutWyrms } from "../unit/support/shippedData";
import { snapshotOfRows } from "../unit/support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const PLAYER = 0;
const FLIGHT_TICKS = 400;

function requiredUnit(id: string): NonNullable<ReturnType<typeof defs.unit>> {
  const entry = defs.unit(id);
  if (!entry) throw new Error(`shipped data lacks ${id}`);
  return entry;
}

const lifterDef = requiredUnit("lifter");
const harvesterDef = requiredUnit("harvester");

function newSim(): Sim {
  return createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 3 },
    level,
  );
}

function ownHarvester(sim: Sim): number {
  const { store } = sim.world;
  const found = [...store.alive()].find(
    (id) => store.def[id] === harvesterDef.index && store.owner[id] === PLAYER,
  );
  if (found === undefined) throw new Error("no own harvester on level-01");
  return found;
}

function spawnLifterBeside(sim: Sim, id: number): number {
  const { store } = sim.world;
  return spawnEntity(sim.world, {
    def: lifterDef.index,
    kind: EntityKind.unit,
    owner: PLAYER,
    x: store.x[id] + fromInt(1),
    y: store.y[id],
    hp: lifterDef.def.hp,
  });
}

function rockCellNear(sim: Sim, id: number): { x: number; y: number } {
  const { grid, store } = sim.world;
  const [cx, cy] = [toInt(store.x[id]), toInt(store.y[id])];
  for (let radius = 3; radius < 20; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (grid.inBounds(cx + dx, cy + radius) && grid.terrain(cx + dx, cy + radius) === "rock") {
        return { x: cx + dx, y: cy + radius };
      }
    }
  }
  throw new Error("no rock cell near the harvester");
}

function submit(sim: Sim, command: UnitCommand | undefined): SimEvent[] {
  if (!command) throw new Error("the wired translation produced no command");
  sim.submit(command, PLAYER);
  return sim.step();
}

function stepUntil(sim: Sim, done: () => boolean): void {
  for (let tick = 0; tick < FLIGHT_TICKS && !done(); tick++) sim.step();
  expect(done()).toBe(true);
}

function selectedLifter(id: number): SelectedUnit[] {
  return [selectedUnitFromDef(id, PLAYER, lifterDef.def)];
}

describe("lifter orders on level-01 through the wired translation", () => {
  it("carries a harvester and sets it down on rock", () => {
    const sim = newSim();
    const harvester = ownHarvester(sim);
    const lifter = spawnLifterBeside(sim, harvester);
    const picked: ClickTarget = {
      kind: "entity",
      id: harvester,
      owner: PLAYER,
      unitClass: "harvester",
      refinery: false,
      x: toInt(sim.world.store.x[harvester]),
      y: toInt(sim.world.store.y[harvester]),
    };
    submit(sim, contextOrder(selectedLifter(lifter), picked, PLAYER));
    stepUntil(sim, () => sim.world.store.carriedBy[harvester] === lifter);

    const cell = rockCellNear(sim, harvester);
    submit(sim, liftDropOrder(selectedLifter(lifter), cell, PLAYER));
    stepUntil(sim, () => sim.world.store.carriedBy[harvester] === -1);
    expect(sim.world.grid.terrain(cell.x, cell.y)).toBe("rock");
    expect([toInt(sim.world.store.x[harvester]), toInt(sim.world.store.y[harvester])]).toEqual([
      cell.x,
      cell.y,
    ]);
  });

  it("answers a drop the sim refuses with the reject notice", () => {
    const sim = newSim();
    const harvester = ownHarvester(sim);
    const lifter = spawnLifterBeside(sim, harvester);
    sim.world.store.carriedBy[harvester] = lifter;
    const offMap = { x: sim.world.grid.width + 5, y: 2 };
    const events = submit(sim, liftDropOrder(selectedLifter(lifter), offMap, PLAYER));
    expect(events).toContainEqual({
      type: "commandRejected",
      player: PLAYER,
      reason: "invalidTile",
    });
    const snapshot = { ...snapshotOfRows(1, []), events };
    expect(createRejectNotice(PLAYER).observe(snapshot)).toBe("Invalid tile");
  });
});
