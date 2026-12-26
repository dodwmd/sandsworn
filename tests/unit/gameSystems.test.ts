import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData, type GameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";
import { spawnShipped, withUnitBuildTime } from "./support/shippedData";
import { footprintRect, inside } from "./support/yardFixture";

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
const TICK_LIMIT = 1000;

function newSim(gameData: GameData = data): Sim {
  const players = [
    { id: 0, factionId: "meridian", supplies: 5000, powerProduced: 0, powerUsed: 0, isAI: false },
  ];
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
  installGameSystems(sim, gameData);
  return sim;
}

function place(sim: Sim, id: string, x: number, y: number): number {
  return spawnShipped(sim, defs, id, { owner: 0, x, y });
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
      for (let tick = 0; tick < TICK_LIMIT && !completesOnNextStep(sim); tick++) sim.step();
      expect(
        completesOnNextStep(sim),
        `the queued unit never reached its last build tick within ${TICK_LIMIT} ticks`,
      ).toBe(true);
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

  it("keeps a marching unit off every tile of a multi-tile structure", () => {
    const sim = newSim();
    const barracks = footprintRect("barracks", 10, 10);
    expect(barracks.w * barracks.h).toBeGreaterThan(1);
    place(sim, "barracks", barracks.x, barracks.y);
    const walker = place(sim, "infantry", barracks.x - 4, barracks.y + 1);
    sim.submit(
      { type: "move", unitIds: [walker], x: barracks.x + barracks.w + 3, y: barracks.y + 1 },
      0,
    );
    for (let tick = 0; tick < TICK_LIMIT; tick++) {
      sim.step();
      const at = { x: toInt(sim.world.store.x[walker]), y: toInt(sim.world.store.y[walker]) };
      expect(inside(barracks, at.x, at.y), `tick ${String(tick)} at ${JSON.stringify(at)}`).toBe(
        false,
      );
    }
    expect(toInt(sim.world.store.x[walker])).toBe(barracks.x + barracks.w + 3);
  });
});
