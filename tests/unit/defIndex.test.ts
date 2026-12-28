import { describe, expect, it } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { structure, unit } from "./support/defBuilders";
import { defIndexOf } from "./support/defIndex";

const tables = {
  structures: new Map([["hut", structure("hut", 1, 1, 2000)]]),
  units: new Map([
    ["grunt", unit("grunt")],
    ["scout", unit("scout")],
  ]),
};

describe("defIndexOf", () => {
  it("agrees with the def lookup for structures and units", () => {
    const lookup = createDefLookup({ factions: new Map(), ...tables });
    expect(defIndexOf(tables, "hut")).toBe(lookup.structure("hut")?.index);
    expect(defIndexOf(tables, "scout")).toBe(lookup.unit("scout")?.index);
  });

  it("follows the table when two units swap places", () => {
    const swapped = { ...tables, units: new Map([...tables.units].reverse()) };
    expect(defIndexOf(swapped, "scout")).toBe(defIndexOf(tables, "grunt"));
    expect(defIndexOf(swapped, "grunt")).toBe(defIndexOf(tables, "scout"));
  });

  it("throws on an unknown id", () => {
    expect(() => defIndexOf(tables, "ghost")).toThrow(RangeError);
  });
});
