import { describe, expect, it } from "vitest";
import { isBuildOrderDone } from "../../src/ai/buildOrder";
import type { AiCommand, EnemyConfig } from "../../src/ai/types";
import { built, config, pending, plan, snapshot, unit } from "./support/aiFixtures";

const structure = (id: string): AiCommand => ({
  type: "queueStructure",
  player: 2,
  structureId: id,
});
const withOrder = (buildOrder: string[]): EnemyConfig => ({ ...config, buildOrder });

describe("a structure with no room to stand", () => {
  it("is not queued, and the next entry that fits is", () => {
    const snap = snapshot({ structures: built("power"), unplaceableStructures: ["refinery"] });
    expect(plan(snap, config, 5)).toEqual([structure("barracks")]);
  });

  it("is queued again once room appears", () => {
    const snap = snapshot({ structures: built("power"), unplaceableStructures: [] });
    expect(plan(snap, config, 5)).toEqual([structure("refinery")]);
  });

  it("does not hold back entries that need it, they are skipped too", () => {
    const cfg = withOrder(["power", "refinery", "factory"]);
    const snap = snapshot({ structures: built("power"), unplaceableStructures: ["refinery"] });
    expect(plan(snap, cfg, 5)).toEqual([]);
    expect(isBuildOrderDone(snap, cfg)).toBe(true);
  });

  it("does not make the build order done while an entry can still be queued", () => {
    const snap = snapshot({ structures: built("power"), unplaceableStructures: ["factory"] });
    expect(isBuildOrderDone(snap, config)).toBe(false);
  });

  it("is ignored for an entry that already stands or is being built", () => {
    const standing = snapshot({ structures: built("power"), unplaceableStructures: ["power"] });
    expect(isBuildOrderDone(standing, withOrder(["power"]))).toBe(true);
    const building = snapshot({
      structures: built(),
      pendingStructures: [pending("power")],
      unplaceableStructures: ["power"],
    });
    expect(isBuildOrderDone(building, withOrder(["power"]))).toBe(true);
  });

  it("skips only the second of two copies when room is short", () => {
    const snap = snapshot({ structures: built("power"), unplaceableStructures: ["power"] });
    expect(plan(snap, withOrder(["power", "power"]), 5)).toEqual([]);
    expect(isBuildOrderDone(snap, withOrder(["power", "power"]))).toBe(true);
  });

  it("lets wave stocking train units instead of waiting for it", () => {
    const economy = built("power", "refinery", "barracks");
    const cfg = withOrder(["power", "refinery", "barracks", "factory"]);
    expect(plan(snapshot({ structures: economy }), cfg, 700)).toEqual([structure("factory")]);
    const blocked = snapshot({ structures: economy, unplaceableStructures: ["factory"] });
    expect(plan(blocked, cfg, 700)).toEqual([
      { type: "queueUnit", player: 2, producerId: 22, unitId: "infantry" },
    ]);
  });

  it("lets a trained wave launch", () => {
    const snap = snapshot({
      structures: built("power", "refinery", "barracks"),
      units: [unit(31, "infantry"), unit(32, "infantry"), unit(33, "scout-buggy")],
      unplaceableStructures: ["factory"],
    });
    expect(
      plan(snap, withOrder(["power", "refinery", "barracks", "factory"]), 700).map((c) => c.type),
    ).toEqual(["attackMove"]);
  });
});
