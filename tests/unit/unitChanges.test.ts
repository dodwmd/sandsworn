import { describe, expect, it } from "vitest";
import { unitChangesOf } from "../../src/game/unitChanges";
import { EntityKind } from "../../src/sim/defs";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const OWN = 0;
const ENEMY = 1;

const unit = (id: number, owner = OWN): Row => ({
  id,
  x: 1,
  y: 1,
  owner,
  kind: EntityKind.unit,
});

function withEvents(rows: Row[], events: object[]): ReturnType<typeof snapshotOfRows> {
  return { ...snapshotOfRows(1, rows), events: events as never };
}

describe("unitChangesOf", () => {
  it("lists the player's own units that are present, not enemies or structures", () => {
    const rows: Row[] = [
      unit(4),
      unit(5, ENEMY),
      { id: 6, x: 1, y: 1, owner: OWN, kind: EntityKind.structure },
      unit(7),
    ];
    expect(unitChangesOf(snapshotOfRows(1, rows), OWN).present).toEqual([4, 7]);
  });

  it("lists the ids named by the player's own death and devoured events", () => {
    const snapshot = withEvents(
      [unit(4)],
      [
        { type: "unitDied", id: 8, owner: OWN, x: 0, y: 0 },
        { type: "unitDevoured", id: 9, owner: OWN, x: 0, y: 0 },
      ],
    );
    expect(unitChangesOf(snapshot, OWN).died).toEqual([8, 9]);
  });

  it("ignores enemy deaths and other event types", () => {
    const snapshot = withEvents(
      [unit(4)],
      [
        { type: "unitDied", id: 8, owner: ENEMY, x: 0, y: 0 },
        { type: "structureDestroyed", id: 3, owner: OWN, x: 0, y: 0, w: 1, h: 1 },
        { type: "harvesterDelivered", id: 4, x: 0, y: 0 },
      ],
    );
    expect(unitChangesOf(snapshot, OWN).died).toEqual([]);
  });
});
