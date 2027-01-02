import { describe, expect, it } from "vitest";
import { buildAiSnapshot } from "../../src/sim/enemy/enemyAiSnapshot";
import { Fog } from "../../src/sim/fog";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { aiWorld, ENEMY_SEAT } from "./support/enemyAiFixture";
import {
  ENEMY_YARD,
  NEUTRAL,
  PLAYER_YARD,
  addItem,
  snapshotOf,
  spawn,
  structureIndex,
  unitIndex,
  viewOf,
} from "./support/enemyAiSnapshotKit";

describe("buildAiSnapshot ownership", () => {
  it("reports the seat, its supplies and only its own structures", () => {
    const world = aiWorld();
    world.players[ENEMY_SEAT].supplies = 321;
    const snapshot = snapshotOf(world);
    expect(snapshot.player).toBe(ENEMY_SEAT);
    expect(snapshot.supplies).toBe(321);
    expect(snapshot.structures).toEqual([{ id: ENEMY_YARD, defId: "yard", x: 13, y: 7 }]);
  });

  it("lists own units with an activity taken from their order", () => {
    const world = aiWorld();
    const idle = spawn(world, "infantry", ENEMY_SEAT, { x: 12, y: 10 });
    const moving = spawn(world, "scout-buggy", ENEMY_SEAT, { x: 14, y: 11 });
    spawn(world, "infantry", 0, { x: 3, y: 9 });
    world.store.order[moving] = Order.Move;
    const holding = spawn(world, "infantry", ENEMY_SEAT, { x: 16, y: 11 });
    world.store.order[holding] = Order.Hold;
    expect(snapshotOf(world).units).toEqual([
      { id: idle, defId: "infantry", x: 12, y: 10, activity: "idle", firing: false },
      { id: moving, defId: "scout-buggy", x: 14, y: 11, activity: "busy", firing: false },
      { id: holding, defId: "infantry", x: 16, y: 11, activity: "busy", firing: false },
    ]);
  });

  it("reports a harvester in any harvest state but Idle as harvesting, whatever its order", () => {
    const world = aiWorld();
    const working = spawn(world, "harvester", ENEMY_SEAT, { x: 12, y: 10 });
    const resting = spawn(world, "harvester", ENEMY_SEAT, { x: 14, y: 10 });
    world.store.state[working] = HarvestState.Mining;
    expect(snapshotOf(world).units.map(({ id, activity }) => [id, activity])).toEqual([
      [working, "harvesting"],
      [resting, "idle"],
    ]);
  });

  it("leaves out units a lifter carries, which the sim rejects as targets of orders", () => {
    const world = aiWorld();
    const free = spawn(world, "infantry", ENEMY_SEAT, { x: 12, y: 10 });
    const carried = spawn(world, "infantry", ENEMY_SEAT, { x: 14, y: 10 });
    world.store.carriedBy[carried] = ENEMY_YARD;
    expect(snapshotOf(world).units.map((unit) => unit.id)).toEqual([free]);
  });

  it("never lists a wyrm among the units", () => {
    const world = aiWorld();
    spawn(world, "sandwyrm", NEUTRAL, { x: 12, y: 10 });
    expect(snapshotOf(world).units).toEqual([]);
  });
});

describe("buildAiSnapshot production", () => {
  it("lists the structures being built with what is still owed", () => {
    const world = aiWorld();
    const power = addItem(world, { spent: 40 });
    addItem(world, { player: 0, cost: 999 });
    expect(snapshotOf(world).pendingStructures).toEqual([
      { id: power, defId: "power", remaining: 110 },
    ]);
  });

  it("lists the units being built, skipping items whose producer is gone", () => {
    const world = aiWorld();
    const unit = addItem(world, {
      producerId: ENEMY_YARD,
      producerGen: world.store.gen[ENEMY_YARD],
      index: unitIndex("infantry"),
      cost: 100,
      spent: 25,
    });
    addItem(world, { producerId: 9, index: unitIndex("infantry") });
    expect(snapshotOf(world).pendingUnits).toEqual([
      { id: unit, defId: "infantry", remaining: 75, producerId: ENEMY_YARD },
    ]);
  });

  it("marks a finished structure ready, fully paid, with a placement site", () => {
    const world = aiWorld();
    const refinery = addItem(world, {
      index: structureIndex("refinery"),
      cost: 450,
      spent: 450,
      ready: true,
    });
    const snapshot = snapshotOf(world);
    expect(snapshot.readyStructures).toEqual([{ id: refinery, defId: "refinery" }]);
    expect(snapshot.pendingStructures).toEqual([{ id: refinery, defId: "refinery", remaining: 0 }]);
    expect(snapshot.placementSites).toEqual({ [refinery]: { x: 13, y: 5 } });
  });

  it("gives two ready structures separate sites", () => {
    const world = aiWorld();
    const power = addItem(world, { ready: true, spent: 150 });
    const refinery = addItem(world, {
      index: structureIndex("refinery"),
      cost: 450,
      spent: 450,
      ready: true,
    });
    expect(snapshotOf(world).placementSites).toEqual({
      [power]: { x: 13, y: 5 },
      [refinery]: { x: 15, y: 5 },
    });
  });

  it("keeps the whole footprint of the first site out of the second one", () => {
    const world = aiWorld();
    const refinery = addItem(world, {
      index: structureIndex("refinery"),
      cost: 450,
      spent: 450,
      ready: true,
    });
    const watch = addItem(world, { index: structureIndex("emplacement"), ready: true });
    expect(snapshotOf(world).placementSites).toEqual({
      [refinery]: { x: 13, y: 5 },
      [watch]: { x: 12, y: 7 },
    });
  });

  it("offers no site for a ready structure that fits nowhere", () => {
    const world = aiWorld();
    world.grid.slabs.fill(0);
    const power = addItem(world, { ready: true, spent: 150 });
    const snapshot = snapshotOf(world);
    expect(snapshot.readyStructures).toEqual([{ id: power, defId: "power" }]);
    expect(snapshot.placementSites).toEqual({});
  });
});

describe("buildAiSnapshot fog of war", () => {
  const fields = [
    { x: 5, y: 5 },
    { x: 18, y: 12 },
    { x: 22, y: 2 },
  ];

  it("keeps glint fields the seat has seen, visible or explored, in level order", () => {
    const world = aiWorld();
    const fog = new Fog(24, 16, 2);
    fog.update(ENEMY_SEAT, [{ x: 5, y: 5, radius: 2 }]);
    fog.update(ENEMY_SEAT, [{ x: 18, y: 12, radius: 2 }]);
    expect(snapshotOf(world, fog, fields).glintSites).toEqual([fields[0], fields[1]]);
  });

  it("keeps every glint field when no fog is installed", () => {
    expect(snapshotOf(aiWorld(), undefined, fields).glintSites).toEqual(fields);
  });

  it("lists enemy structures only while the seat sees them", () => {
    const world = aiWorld();
    const fog = new Fog(24, 16, 2);
    expect(snapshotOf(world, fog).visibleEnemyStructures).toEqual([]);
    fog.update(ENEMY_SEAT, [{ x: 3, y: 5, radius: 1 }]);
    expect(snapshotOf(world, fog).visibleEnemyStructures).toEqual([
      { id: PLAYER_YARD, defId: "yard", x: 3, y: 5 },
    ]);
    fog.update(ENEMY_SEAT, []);
    expect(snapshotOf(world, fog).visibleEnemyStructures).toEqual([]);
  });

  it("lists every enemy structure when no fog is installed, never neutral or own ones", () => {
    const world = aiWorld();
    spawn(world, "emplacement", NEUTRAL, { x: 20, y: 14 });
    spawn(world, "infantry", 0, { x: 3, y: 9 });
    expect(snapshotOf(world).visibleEnemyStructures).toEqual([
      { id: PLAYER_YARD, defId: "yard", x: 3, y: 5 },
    ]);
  });
});
describe("buildAiSnapshot guards", () => {
  it("skips queue items whose definition index is unknown", () => {
    const world = aiWorld();
    addItem(world, { index: 999 });
    addItem(world, {
      index: 999,
      producerId: ENEMY_YARD,
      producerGen: world.store.gen[ENEMY_YARD],
    });
    const snapshot = snapshotOf(world);
    expect(snapshot.pendingStructures).toEqual([]);
    expect(snapshot.pendingUnits).toEqual([]);
  });

  it("refuses a seat the world does not have", () => {
    expect(() => buildAiSnapshot(viewOf(aiWorld()), 5)).toThrow("unknown player 5");
  });
});
