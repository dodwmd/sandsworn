import { describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "../golden/golden";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { hashWorld } from "../../src/sim/hash";
import type { Terrain } from "../../src/sim/terrain";
import { Sim } from "../../src/sim/tick";
import { createWorld, type SimEvent } from "../../src/sim/world";
import { requireLevel, spawnShipped } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const SIZE = 32;
const ROCK = { x: 3, y: 9 };
const RESCUE_TICKS = 40;

function newSim(): Sim {
  const tiles = Array.from({ length: SIZE * SIZE }, (): Terrain => "sand");
  tiles[ROCK.y * SIZE + ROCK.x] = "rock";
  const players = [
    { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  ];
  const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 7, players, tiles }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  return sim;
}

function spawnAt(sim: Sim, id: string, x: number, y: number): number {
  return spawnShipped(sim, defs, id, { owner: 0, x, y });
}

function huntedHarvester(): { sim: Sim; lifter: number; harvester: number; wyrm: number } {
  const sim = newSim();
  const harvester = spawnAt(sim, "harvester", 8, 4);
  const lifter = spawnAt(sim, "lifter", 8, 4);
  const wyrm = spawnAt(sim, "sandwyrm", 9, 4);
  sim.world.store.owner[wyrm] = -1;
  return { sim, lifter, harvester, wyrm };
}

function devoured(events: readonly SimEvent[]): number[] {
  return events.flatMap((event) => (event.type === "unitDevoured" ? [event.id] : []));
}

function rescueRun(): { sim: Sim; harvester: number; events: SimEvent[] } {
  const { sim, lifter, harvester } = huntedHarvester();
  sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
  const events = [...sim.step()];
  sim.submit({ type: "liftDrop", lifterId: lifter, ...ROCK }, 0);
  for (let tick = 0; tick < RESCUE_TICKS; tick++) events.push(...sim.step());
  return { sim, harvester, events };
}

describe("lifter through installGameSystems", () => {
  it("devours an unlifted harvester next to the wyrm on the first tick", () => {
    const { sim, harvester } = huntedHarvester();
    expect(devoured(sim.step())).toEqual([harvester]);
  });

  it("does not devour a harvester that is lifted away to rock", () => {
    const { sim, harvester, events } = rescueRun();
    expect(devoured(events)).toEqual([]);
    expect(sim.world.store.isAlive(harvester)).toBe(true);
    expect(toInt(sim.world.store.x[harvester])).toBe(ROCK.x);
    expect(toInt(sim.world.store.y[harvester])).toBe(ROCK.y);
    expect(sim.world.grid.isSafe(ROCK.x, ROCK.y)).toBe(true);
    expect(events).toContainEqual({ type: "unitDropped", id: harvester, ...ROCK });
  });

  it("replays to the pinned hash", () => {
    expectGolden("lifter.rescue", atTicks([RESCUE_TICKS + 1], [hashWorld(rescueRun().sim.world)]));
  });

  it("replays to the same hash twice", () => {
    expect(hashWorld(rescueRun().sim.world)).toBe(hashWorld(rescueRun().sim.world));
  });

  it("lifts before the wyrm acts: the harvester is carried on the tick the wyrm would eat it", () => {
    const { sim, lifter, harvester } = huntedHarvester();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    expect(devoured(sim.step())).toEqual([]);
    expect(sim.world.store.carriedBy[harvester]).toBe(lifter);
  });

  it("lifts before the vibration emitter: a unit lifted this tick adds no vibration this tick", () => {
    const sim = newSim();
    const harvester = spawnAt(sim, "harvester", 8, 4);
    const lifter = spawnAt(sim, "lifter", 7, 4);
    sim.submit({ type: "move", unitIds: [harvester], x: 8, y: 14 }, 0);
    sim.step();
    const heard = sim.world.vibration.strongest().value;
    expect(heard).toBeGreaterThan(0);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    sim.step();
    expect(sim.world.vibration.strongest().value).toBe(heard - 1);
  });

  it("runs movement before the lifter: a target that crosses into the next tile this tick is lifted from that tile", () => {
    const sim = newSim();
    const harvester = spawnAt(sim, "harvester", 8, 4);
    const lifter = spawnAt(sim, "lifter", 8, 5);
    sim.submit({ type: "move", unitIds: [harvester], x: 12, y: 4 }, 0);
    for (let tick = 0; tick < 12; tick++) sim.step();
    expect(toInt(sim.world.store.x[harvester])).toBe(8);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    sim.step();
    expect(sim.world.store.carriedBy[harvester]).toBe(lifter);
    expect(sim.world.store.x[lifter]).toBe(fromInt(9));
  });

  it("moves the lifter before the cargo follows: the cargo shares the lifter's final position", () => {
    const { sim, lifter, harvester } = huntedHarvester();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    sim.step();
    sim.submit({ type: "move", unitIds: [lifter], x: 8, y: 14 }, 0);
    sim.step();
    const { x, y } = sim.world.store;
    expect(y[lifter]).toBeGreaterThan(fromInt(4));
    expect(x[harvester]).toBe(x[lifter]);
    expect(y[harvester]).toBe(y[lifter]);
  });
});
