import { describe, expect, it } from "vitest";
import { aiWorld, ENEMY_SEAT } from "./support/enemyAiFixture";
import { ENEMY_YARD, PLAYER_YARD, snapshotOf } from "./support/enemyAiSnapshotKit";

describe("buildAiSnapshot structure health", () => {
  it("reports current hit points of own structures only", () => {
    const world = aiWorld();
    world.store.hp[ENEMY_YARD] = 321;
    world.store.hp[PLAYER_YARD] = 5;
    const snapshot = snapshotOf(world);
    expect(snapshot.player).toBe(ENEMY_SEAT);
    expect(snapshot.structureHealth).toEqual({ [ENEMY_YARD]: 321 });
  });
});
