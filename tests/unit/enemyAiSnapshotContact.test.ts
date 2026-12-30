import { describe, expect, it } from "vitest";
import { aiWorld, ENEMY_SEAT } from "./support/enemyAiFixture";
import { snapshotOf } from "./support/enemyAiSnapshotKit";

const PLAYER_SEAT = 0;

describe("buildAiSnapshot engagement", () => {
  it("reports engaged from the battle latch of its own seat only", () => {
    const world = aiWorld();
    expect(snapshotOf(world).engaged).toBe(false);
    world.battle.engaged[PLAYER_SEAT] = 1;
    expect(snapshotOf(world).engaged).toBe(false);
    world.battle.engaged[ENEMY_SEAT] = 1;
    expect(snapshotOf(world).engaged).toBe(true);
  });
});
