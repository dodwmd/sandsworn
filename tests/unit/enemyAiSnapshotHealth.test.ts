import { describe, expect, it } from "vitest";
import { aiWorld, ENEMY_SEAT } from "./support/enemyAiFixture";
import { ENEMY_YARD, PLAYER_YARD, snapshotOf, spawn } from "./support/enemyAiSnapshotKit";

describe("buildAiSnapshot structure health", () => {
  it("reports current hit points of own structures only", () => {
    const world = aiWorld();
    world.store.hp[ENEMY_YARD] = 321;
    world.store.hp[PLAYER_YARD] = 5;
    const snapshot = snapshotOf(world);
    expect(snapshot.player).toBe(ENEMY_SEAT);
    expect(snapshot.structureHealth).toEqual({ [ENEMY_YARD]: 321 });
  });

  it("marks a unit with a weapon still cooling down as firing", () => {
    const world = aiWorld();
    const shooter = spawn(world, "infantry", ENEMY_SEAT, { x: 12, y: 10 });
    const quiet = spawn(world, "infantry", ENEMY_SEAT, { x: 14, y: 10 });
    world.store.cooldown[shooter] = 3;
    const firing = Object.fromEntries(snapshotOf(world).units.map((u) => [u.id, u.firing]));
    expect(firing).toEqual({ [shooter]: true, [quiet]: false });
  });
});
