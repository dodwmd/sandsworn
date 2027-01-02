import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadRules } from "../../src/data/rules";
import rulesJson from "../../src/data/rules.json";
import { loadGameData, type GameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { WyrmState } from "../../src/sim/wyrmMove";
import type { Terrain } from "../../src/sim/terrain";
import { createWorld } from "../../src/sim/world";
import { requireLevel, spawnShipped, withStorms, withUnitBuildTime } from "./support/shippedData";
import { warningsForAssetAt, withWarningRange } from "./support/warningScenario";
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
const ROCK = { x: 4, y: 4 };
const STORM_DAMAGE = 3;

function newSim(gameData: GameData = data, level = requireLevel(gameData, "level-01")): Sim {
  const players = [
    { id: 0, factionId: "meridian", supplies: 5000, powerProduced: 0, powerUsed: 0, isAI: false },
  ];
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
  installGameSystems(sim, gameData, level);
  return sim;
}

const SWEEP = {
  warnTicks: 0,
  startTick: 0,
  durationTicks: 100_000,
  dir: 0,
  speed: 10_000,
  width: 200,
  damage: STORM_DAMAGE,
};

function rockSimUnderStorm(): Sim {
  const tiles = new Array<Terrain>(32 * 32).fill("sand");
  tiles[ROCK.y * 32 + ROCK.x] = "rock";
  const players = [
    { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  ];
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players, tiles }));
  installGameSystems(sim, data, withStorms(requireLevel(data, "level-01"), [SWEEP]));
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
  it("installs movement, flight, lifter, vibration, wyrms, wyrm disturbance, combat, idle response, victory, economy, production, harvester relief, storm and the order queue once each and the Sim-owned fog layer", () => {
    const sim = newSim();
    expect(sim.systems).toHaveLength(15);
    expect(sim.handlers).toHaveLength(5);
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

  it("emits vibration for a unit that starts moving this tick (vibration after movement)", () => {
    const sim = newSim();
    const walker = place(sim, "infantry", 4, 4);
    sim.step();
    expect(sim.world.vibration.strongest().value).toBe(0);
    sim.submit({ type: "move", unitIds: [walker], x: 12, y: 4 }, 0);
    sim.step();
    expect(sim.world.vibration.strongest().value).toBeGreaterThan(0);
  });

  it("gives a mover the shipped moveVibration at its tile after one step", () => {
    const sim = newSim();
    const walker = place(sim, "infantry", 5, 2);
    sim.submit({ type: "move", unitIds: [walker], x: 12, y: 2 }, 0);
    sim.step();
    const x = toInt(sim.world.store.x[walker]);
    expect(sim.world.vibration.at(x, 2)).toBe(loadRules(rulesJson).moveVibration);
  });

  it("lets a wyrm hunt, and warn about, this tick's vibration (wyrms after vibration)", () => {
    const sim = newSim();
    const wyrm = place(sim, "sandwyrm", 10, 4);
    sim.world.store.owner[wyrm] = -1;
    const walker = place(sim, "infantry", 4, 4);
    sim.submit({ type: "move", unitIds: [walker], x: 4, y: 12 }, 0);
    const events = sim.step();
    expect(sim.world.store.state[wyrm]).toBe(WyrmState.Hunt);
    expect(events).toContainEqual({ type: "wyrmWarning", assetId: walker, owner: 0, x: 9, y: 4 });
  });

  it.each([
    ["warns for an asset just inside the 20-tile range of level-01", 1, 1],
    ["stays silent for an asset just outside the 20-tile range of level-01", 0, 0],
  ])("%s", (_label, assetX, expected) => {
    expect(warningsForAssetAt(newSim(), assetX)).toBe(expected);
  });

  it("follows the warning range of the level it is given, not a constant", () => {
    const small = withWarningRange(requireLevel(data, "level-01"), 2000);
    expect(warningsForAssetAt(newSim(data, small), 19)).toBe(1);
    expect(warningsForAssetAt(newSim(data, small), 18)).toBe(0);
  });

  it("runs wyrms before production: a unit spawned next to a wyrm survives its spawn tick", () => {
    const sim = newSim();
    place(sim, "power", 1, 1);
    const barracks = place(sim, "barracks", 8, 1);
    const wyrm = place(sim, "sandwyrm", 20, 20);
    sim.world.store.owner[wyrm] = -1;
    sim.submit({ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }, 0);
    sim.step();
    for (let tick = 0; tick < TICK_LIMIT && !completesOnNextStep(sim); tick++) sim.step();
    sim.world.store.x[wyrm] = fromInt(SPAWN_AFTER_MOVEMENT.x);
    sim.world.store.y[wyrm] = fromInt(SPAWN_AFTER_MOVEMENT.y + 1);
    expect(sim.step().map((event) => event.type)).not.toContain("unitDevoured");
    expect(infantryOtherThan(sim, -1)).toHaveLength(1);
    expect(sim.step().map((event) => event.type)).toContain("unitDevoured");
  });

  it("runs the storm after movement: a unit stepping off rock into the storm is hurt on that same tick", () => {
    const sim = rockSimUnderStorm();
    const walker = place(sim, "infantry", ROCK.x, ROCK.y);
    const full = sim.world.store.hp[walker];
    sim.submit({ type: "move", unitIds: [walker], x: 12, y: ROCK.y }, 0);
    let steps = 0;
    while (toInt(sim.world.store.x[walker]) === ROCK.x && steps++ < TICK_LIMIT) {
      sim.step();
      const onRock = toInt(sim.world.store.x[walker]) === ROCK.x;
      expect(sim.world.store.hp[walker]).toBe(onRock ? full : full - STORM_DAMAGE);
    }
    expect(toInt(sim.world.store.x[walker])).toBe(ROCK.x + 1);
  });

  it("installs every storm of the level: two overlapping storms both hurt in the same tick", () => {
    const storm = { ...SWEEP, damage: 3 };
    const level = withStorms(requireLevel(data, "level-01"), [storm, { ...storm, damage: 7 }]);
    const sim = newSim(data, level);
    const walker = place(sim, "infantry", 10, 10);
    const full = sim.world.store.hp[walker];
    sim.step();
    sim.step();
    expect(sim.world.store.hp[walker]).toBe(full - 10);
  });

  it("sizes the storm entry from the world grid, not the level map", () => {
    const level = requireLevel(data, "level-01");
    expect(level.map.width).toBeGreaterThan(32);
    const westward = { ...SWEEP, dir: 180, speed: 1000 };
    const sim = newSim(data, withStorms(level, [westward]));
    const walker = place(sim, "infantry", 10, 10);
    const full = sim.world.store.hp[walker];
    for (let tick = 0; tick < 21; tick++) sim.step();
    expect(sim.world.store.hp[walker]).toBe(full);
    sim.step();
    expect(sim.world.store.hp[walker]).toBe(full - SWEEP.damage);
  });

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
