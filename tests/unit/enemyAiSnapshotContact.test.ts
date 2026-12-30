import { describe, expect, it } from "vitest";
import { Fog } from "../../src/sim/fog";
import { aiWorld, ENEMY_SEAT } from "./support/enemyAiFixture";
import { ENEMY_YARD, NEUTRAL, snapshotOf, spawn } from "./support/enemyAiSnapshotKit";

const PLAYER_SEAT = 0;

describe("buildAiSnapshot contact", () => {
  it("reports engaged from the battle latch of its own seat only", () => {
    const world = aiWorld();
    expect(snapshotOf(world).engaged).toBe(false);
    world.battle.engaged[PLAYER_SEAT] = 1;
    expect(snapshotOf(world).engaged).toBe(false);
    world.battle.engaged[ENEMY_SEAT] = 1;
    expect(snapshotOf(world).engaged).toBe(true);
  });

  it("lists hostile units the seat sees, never its own, neutral or carried ones", () => {
    const world = aiWorld();
    const fog = new Fog(24, 16, 2);
    spawn(world, "infantry", PLAYER_SEAT, { x: 3, y: 9 });
    spawn(world, "infantry", PLAYER_SEAT, { x: 20, y: 12 });
    spawn(world, "infantry", ENEMY_SEAT, { x: 12, y: 10 });
    spawn(world, "infantry", NEUTRAL, { x: 3, y: 10 });
    fog.update(ENEMY_SEAT, [
      { x: 3, y: 9, radius: 1 },
      { x: 12, y: 10, radius: 1 },
    ]);
    expect(snapshotOf(world, fog).visibleHostileUnits).toEqual([{ x: 3, y: 9 }]);
  });

  it("never lists a hostile unit that is being carried", () => {
    const world = aiWorld();
    const carried = spawn(world, "infantry", PLAYER_SEAT, { x: 3, y: 9 });
    world.store.carriedBy[carried] = ENEMY_YARD;
    expect(snapshotOf(world).visibleHostileUnits).toEqual([]);
  });

  it("lists every hostile unit when no fog is installed", () => {
    const world = aiWorld();
    spawn(world, "infantry", PLAYER_SEAT, { x: 3, y: 9 });
    spawn(world, "infantry", PLAYER_SEAT, { x: 20, y: 12 });
    expect(snapshotOf(world).visibleHostileUnits).toEqual([
      { x: 3, y: 9 },
      { x: 20, y: 12 },
    ]);
  });
});
