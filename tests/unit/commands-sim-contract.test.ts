import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/command-schema";
import { loadGameData } from "../../src/data/loader";
import type { UnitDef } from "../../src/data/schema";
import {
  attackMoveOrder,
  contextOrder,
  holdOrder,
  liftDropOrder,
  selectedUnitFromDef,
  stopOrder,
  type SelectedUnit,
  type UnitCommand,
} from "../../src/ui/commands";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { makeSim } from "./sim-fixture";

const toSim = (command: UnitCommand): Command => command;
const data = loadGameData({ factions, structures, units, levels: [levels], story });
const def = (id: string): UnitDef => {
  const found = data.units.get(id);
  if (!found) throw new Error(`missing unit ${id}`);
  return found;
};

const ME = 0;
const armed = (id: number, owner = ME): SelectedUnit => ({
  id,
  owner,
  armed: true,
  lifts: false,
  harvests: false,
});

function rejectionsOf(command: UnitCommand | undefined): string[] {
  if (!command) throw new Error("no command produced");
  const { sim } = makeSim();
  return acceptedBy(sim, toSim(command));
}

function acceptedBy(sim: ReturnType<typeof makeSim>["sim"], command: Command): string[] {
  sim.submit(command, ME);
  const events = sim.step();
  return events.flatMap((e) => (e.type === "commandRejected" ? [e.reason] : []));
}

describe("UI commands are accepted by the real sim", () => {
  const { mine, mine2, theirs } = makeSim();
  const group = [armed(mine), armed(mine2)];
  const lifter: SelectedUnit = { ...armed(mine), armed: false, lifts: true };
  const harvester: SelectedUnit = { ...armed(mine), armed: false, harvests: true };

  const cases: [string, () => UnitCommand | undefined][] = [
    ["move", () => contextOrder(group, { kind: "ground", x: 3, y: 3 }, ME)],
    ["harvest", () => contextOrder([harvester], { kind: "glint", x: 3, y: 3 }, ME)],
    [
      "returnCargo",
      () =>
        contextOrder(
          [harvester],
          {
            kind: "entity",
            id: mine2,
            owner: ME,
            unitClass: "vehicle",
            refinery: true,
            x: 4,
            y: 4,
          },
          ME,
        ),
    ],
    [
      "attack",
      () =>
        contextOrder(
          group,
          {
            kind: "entity",
            id: theirs,
            owner: 1,
            unitClass: "vehicle",
            refinery: false,
            x: 4,
            y: 4,
          },
          ME,
        ),
    ],
    ["attackMove", () => attackMoveOrder(group, { x: 3, y: 3 }, ME)],
    ["queued move", () => contextOrder(group, { kind: "ground", x: 3, y: 3 }, ME, true)],
    ["queued attackMove", () => attackMoveOrder(group, { x: 3, y: 3 }, ME, true)],
    [
      "queued attack",
      () =>
        contextOrder(
          group,
          {
            kind: "entity",
            id: theirs,
            owner: 1,
            unitClass: "vehicle",
            refinery: false,
            x: 4,
            y: 4,
          },
          ME,
          true,
        ),
    ],
    ["stop", () => stopOrder(group, ME)],
    ["holdPosition", () => holdOrder(group, ME)],
    [
      "liftPickup",
      () =>
        contextOrder(
          [lifter],
          {
            kind: "entity",
            id: mine2,
            owner: ME,
            unitClass: "vehicle",
            refinery: false,
            x: 4,
            y: 4,
          },
          ME,
        ),
    ],
    ["liftDrop", () => liftDropOrder([lifter], { x: 3, y: 3 }, ME)],
    [
      "mixed-owner selection",
      () => contextOrder([...group, armed(theirs, 1)], { kind: "ground", x: 3, y: 3 }, ME),
    ],
  ];

  it.each(cases)("%s produces a command the sim does not reject", (_name, build) => {
    expect(rejectionsOf(build())).toEqual([]);
  });

  it("covers every command type the UI can produce", () => {
    const types = cases.flatMap(([, build]) => build()?.type ?? []);
    expect(new Set(types)).toEqual(
      new Set([
        "move",
        "harvest",
        "returnCargo",
        "attack",
        "attackMove",
        "stop",
        "holdPosition",
        "liftPickup",
        "liftDrop",
      ]),
    );
  });
});

describe("selectedUnitFromDef", () => {
  it("maps shipped defs to capability flags", () => {
    expect(selectedUnitFromDef(1, 2, def("harvester"))).toEqual({
      id: 1,
      owner: 2,
      armed: false,
      lifts: false,
      harvests: true,
    });
    expect(selectedUnitFromDef(3, 0, def("lifter"))).toMatchObject({ lifts: true, armed: false });
    expect(selectedUnitFromDef(4, 0, def("medium-tank"))).toMatchObject({
      armed: true,
      lifts: false,
      harvests: false,
    });
  });
});
