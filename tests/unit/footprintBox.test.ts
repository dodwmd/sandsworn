import { describe, expect, it } from "vitest";
import { combatTable } from "../../src/sim/combatTable";
import { EntityKind } from "../../src/sim/defs";
import { footprintBox } from "../../src/sim/footprintBox";
import { SpatialHash } from "../../src/sim/spatial";
import { candidatesInReach, indexTarget } from "../../src/sim/targetSearch";
import { createWorld, spawnEntity } from "../../src/sim/world";
import { data, defs, multipliers } from "./support/combatFixture";

const table = combatTable(data, multipliers);

function place(
  id: string,
  kind: "structure" | "unit",
  x: number,
  y: number,
): { world: ReturnType<typeof createWorld>; entity: number } {
  const world = createWorld({ width: 64, height: 64, seed: 1, players: [] });
  const entry = kind === "structure" ? defs.structure(id) : defs.unit(id);
  if (!entry) throw new Error(`${id} missing`);
  const entity = spawnEntity(world, {
    def: entry.index,
    kind: kind === "structure" ? EntityKind.structure : EntityKind.unit,
    owner: 0,
    x,
    y,
    hp: 1,
  });
  return { world, entity };
}

describe("footprintBox of a shipped 3x2 refinery at tile (10,10) offset by 1000 and 3000 units", () => {
  const { world, entity } = place("refinery", "structure", 656360, 658360);

  it("spans three tiles in x and two in y, with the literal edges and centre", () => {
    expect(footprintBox(world, table, entity)).toEqual({
      left: 656360,
      top: 658360,
      right: 852968,
      bottom: 789432,
      centreX: 754664,
      centreY: 723896,
    });
  });
});

describe("footprintBox of other shapes", () => {
  it.each([
    [
      "yard",
      "structure",
      0,
      0,
      { left: 0, top: 0, right: 196608, bottom: 196608, centreX: 98304, centreY: 98304 },
    ],
    [
      "power",
      "structure",
      65536,
      131072,
      { left: 65536, top: 131072, right: 196608, bottom: 262144, centreX: 131072, centreY: 196608 },
    ],
    [
      "infantry",
      "unit",
      1000,
      2000,
      { left: 1000, top: 2000, right: 66536, bottom: 67536, centreX: 33768, centreY: 34768 },
    ],
  ] as const)("%s at its literal position", (id, kind, x, y, expected) => {
    const { world, entity } = place(id, kind, x, y);
    expect(footprintBox(world, table, entity)).toEqual(expected);
  });
});

describe("indexTarget with a non-square footprint", () => {
  it("indexes a 3x2 refinery at x + 1.5 tiles and y + 1 tile, found exactly at the bound", () => {
    const { world, entity } = place("refinery", "structure", 656360, 658360);
    const index = new SpatialHash(64, 64, 4);
    indexTarget(index, world, table, entity);
    const centreX = 656360 + 98304;
    const centreY = 658360 + 65536;
    const found = (x: number, y: number): number[] => candidatesInReach(index, { x, y }, 1000, 0);
    expect(found(centreX + 1000, centreY)).toEqual([entity]);
    expect(found(centreX + 1001, centreY)).toEqual([]);
    expect(found(centreX, centreY + 1000)).toEqual([entity]);
    expect(found(centreX, centreY + 1001)).toEqual([]);
    expect(found(centreX - 1000, centreY)).toEqual([entity]);
    expect(found(centreX, centreY - 1001)).toEqual([]);
  });
});
