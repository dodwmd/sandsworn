import { describe, expect, it } from "vitest";
import { rallyCellAt, rallyCellsOf } from "../../src/game/rally";
import type { SnapshotMessage } from "../../src/game/protocol";
import { snapshotOfRows } from "./support/snapshotFixtures";

const OWN = 0;
const ENEMY = 1;

function withRally(rallies: readonly (readonly [number, number])[]): SnapshotMessage {
  const base = snapshotOfRows(
    1,
    rallies.map((_, id) => ({ id, x: id, y: id, owner: id === 2 ? ENEMY : OWN })),
  );
  return {
    ...base,
    entities: {
      ...base.entities,
      rallyX: Int16Array.from(rallies, ([x]) => x),
      rallyY: Int16Array.from(rallies, ([, y]) => y),
    },
  };
}

describe("rally cells of the selection", () => {
  const snapshot = withRally([
    [5, 9],
    [0, 0],
    [3, 3],
  ]);

  it("reads the wire value back as the cell the sim stored", () => {
    expect(rallyCellAt(snapshot.entities, 0)).toEqual({ x: 4, y: 8 });
    expect(rallyCellAt(snapshot.entities, 1)).toBeUndefined();
  });

  it("treats a lone zero in either column as no rally", () => {
    const half = withRally([[0, 4]]);
    expect(rallyCellAt(half.entities, 0)).toBeUndefined();
  });

  it("lists the rally of each selected own producer that has one", () => {
    expect(rallyCellsOf(snapshot, [0, 1])).toEqual([{ x: 4, y: 8 }]);
  });

  it("never lists an enemy rally, a vanished id or an unselected producer", () => {
    expect(rallyCellsOf(snapshot, [2, 77])).toEqual([]);
    expect(rallyCellsOf(snapshot, [])).toEqual([]);
  });
});
