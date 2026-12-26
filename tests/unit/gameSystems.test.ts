import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData, type GameData } from "../../src/data/loader";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { createWorld, spawnEntity } from "../../src/sim/world";
import { withUnitBuildTime } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const BUILD_TIMES: [string, number | undefined][] = [
  ["90", 90],
  ["150", 150],
  ["the shipped value", undefined],
];
const PARKED_ON_EXIT = { x: 8, y: 3 };
const PARKED_DESTINATION = { x: 2, y: 3 };
const SPAWN_AFTER_MOVEMENT = { x: 8, y: 3 };

function newSim(gameData: GameData = data): Sim {
  const players = [
    { id: 0, factionId: "meridian", supplies: 5000, powerProduced: 0, powerUsed: 0, isAI: false },
  ];
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
  installGameSystems(sim, gameData);
  return sim;
}

function place(sim: Sim, id: string, x: number, y: number): number {
  const structure = defs.structure(id);
  const unit = defs.unit(id);
  const entry = structure ?? unit;
  if (!entry) throw new Error(`shipped data has no definition '${id}'`);
  return spawnEntity(sim.world, {
    def: entry.index,
    kind: structure ? EntityKind.structure : EntityKind.unit,
    owner: 0,
    x: fromInt(x),
    y: fromInt(y),
    hp: entry.def.hp,
  });
}

function infantryOtherThan(sim: Sim, parked: number): number[] {
  const index = defs.unit("infantry")?.index;
  return [...sim.world.store.alive()].filter(
    (id) => id !== parked && sim.world.store.def[id] === index,
  );
}

function completesOnNextStep(sim: Sim): boolean {
  const [item, ...rest] = sim.world.production.items;
  expect(rest).toEqual([]);
  expect(item.ready).toBe(false);
  return item.progress + item.buildSpeed >= item.total;
}

describe("installGameSystems", () => {
  it("installs movement and production once each and the Sim-owned fog layer", () => {
    const sim = newSim();
    expect(sim.systems).toHaveLength(2);
    expect(sim.handlers).toHaveLength(2);
    expect(sim.fog).toBeDefined();
  });

  it.each(BUILD_TIMES)(
    "runs movement before production at build time %s: a unit spawns onto the tiles left after this tick's movement",
    (_label, buildTime) => {
      const gameData = buildTime ? withUnitBuildTime(data, "infantry", buildTime) : data;
      const sim = newSim(gameData);
      place(sim, "power", 1, 1);
      const barracks = place(sim, "barracks", 8, 1);
      const parked = place(sim, "infantry", PARKED_ON_EXIT.x, PARKED_ON_EXIT.y);
      sim.submit({ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }, 0);
      sim.step();
      while (!completesOnNextStep(sim)) sim.step();
      expect(infantryOtherThan(sim, parked)).toEqual([]);
      sim.submit({ type: "move", unitIds: [parked], ...PARKED_DESTINATION }, 0);
      sim.step();
      const spawned = infantryOtherThan(sim, parked);
      expect(spawned).toHaveLength(1);
      expect({
        x: toInt(sim.world.store.x[spawned[0]]),
        y: toInt(sim.world.store.y[spawned[0]]),
      }).toEqual(SPAWN_AFTER_MOVEMENT);
    },
  );
});
