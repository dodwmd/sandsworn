import { describe, expect, it } from "vitest";
import type { HudRecord } from "../../src/game/protocol";
import { SLAB_ITEM_ID, slabItem } from "../../src/game/slabItem";
import { EMPTY_HUD } from "./support/snapshotFixtures";

const COST = 20;
const hud = (patch: Partial<HudRecord>): HudRecord => ({ ...EMPTY_HUD, ...patch });

describe("slab item", () => {
  it("lists the slab at its data cost with nothing queued", () => {
    expect(slabItem(COST, hud({ supplies: 100 }))).toEqual({
      id: SLAB_ITEM_ID,
      name: "Concrete Slab",
      cost: COST,
      queued: 0,
    });
  });

  it("is available when the uncommitted glint covers exactly the cost", () => {
    expect(slabItem(COST, hud({ supplies: 70, committed: 50 })).reason).toBeUndefined();
  });

  it("is disabled with a reason one glint short of the cost", () => {
    expect(slabItem(COST, hud({ supplies: 69, committed: 50 })).reason).toBe("Not enough glint");
  });
});
