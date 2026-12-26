import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { sightTable } from "../../src/sim/sight";
import { defs, FORT, HALL, HUT, SCOUT, tables } from "./support/fogFixture";

const maps = (sights: Record<string, number>): Parameters<typeof sightTable>[0] => ({
  structures: new Map([["s", { sight: sights.s }]]),
  units: new Map([["u", { sight: sights.u }]]),
});

describe("sightTable", () => {
  it("floors thousandths of a tile to whole tiles, structures first then units", () => {
    expect([...sightTable(maps({ s: 5000, u: 1999 }))]).toEqual([5, 1]);
    expect([...sightTable(maps({ s: 999, u: 1000 }))]).toEqual([0, 1]);
  });

  it("is indexed exactly like the def lookup", () => {
    const table = sightTable(tables);
    expect(table[defs.structure("hut")?.index ?? -1]).toBe(2);
    expect(table[defs.structure("fort")?.index ?? -1]).toBe(2);
    expect(table[defs.unit("scout")?.index ?? -1]).toBe(3);
    expect(table[defs.structure("hall")?.index ?? -1]).toBe(2);
    expect([HUT, FORT, HALL, SCOUT]).toEqual([0, 1, 2, 3]);
    expect(table).toHaveLength(4);
  });

  it("gives every shipped unit and structure a positive sight", () => {
    const shipped = (
      list: readonly { id: string; sight: number }[],
    ): Map<string, { sight: number }> => new Map(list.map((def) => [def.id, def]));
    const table = sightTable({ structures: shipped(structures), units: shipped(units) });
    expect(table).toHaveLength(structures.length + units.length);
    expect([...table].every((tiles) => tiles > 0)).toBe(true);
  });
});
