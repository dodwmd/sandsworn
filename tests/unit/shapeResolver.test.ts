import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { defsInIndexOrder, EntityKind } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";

const data = loadGameData(rawGameContent);
const ordered = defsInIndexOrder(data.structures, data.units);
const wireKind = (kind: "structure" | "unit"): number => EntityKind[kind];
const resolve = createShapeResolver(data);
const FIRST_STRUCTURE = defIndexOf(data, [...data.structures.keys()][0]);

describe("createShapeResolver", () => {
  it("draws each def with its own mesh key, indexed by the registry order", () => {
    ordered.forEach((entry, index) => {
      expect(resolve(index, wireKind(entry.kind)).mesh, entry.def.id).toBe(entry.def.mesh);
    });
  });

  it("sizes structures to their footprint and leaves units without one", () => {
    ordered.forEach((entry, index) => {
      const shape = resolve(index, wireKind(entry.kind));
      if (entry.kind === "unit") expect(shape.footprint).toBeUndefined();
      else expect(shape.footprint).toEqual(entry.def.footprint);
    });
  });

  it("separates same-mesh structures of different footprints", () => {
    const [yard] = [...data.structures.values()];
    const wide = { ...yard, id: "wide-yard", footprint: { w: 5, h: 1 } };
    const tables = {
      structures: new Map([
        [yard.id, yard],
        [wide.id, wide],
      ]),
      units: new Map(),
    };
    const custom = createShapeResolver(tables);
    const [yardKey, wideKey] = [yard.id, wide.id].map(
      (id) => custom(defIndexOf(tables, id), EntityKind.structure).key,
    );
    expect(yardKey).not.toBe(wideKey);
  });

  it("returns the same shape object for the same def", () => {
    expect(resolve(FIRST_STRUCTURE, EntityKind.structure)).toBe(
      resolve(FIRST_STRUCTURE, EntityKind.structure),
    );
  });

  it("rejects a def index beyond the registry", () => {
    expect(() => resolve(ordered.length, EntityKind.unit)).toThrow(RangeError);
  });

  it("rejects a negative def index", () => {
    expect(() => resolve(-1, EntityKind.unit)).toThrow(RangeError);
  });

  it("rejects a wire kind that disagrees with the registry", () => {
    const [firstUnit] = data.units.keys();
    expect(() => resolve(defIndexOf(data, firstUnit), EntityKind.structure)).toThrow(/entity kind/);
    expect(() => resolve(FIRST_STRUCTURE, EntityKind.unit)).toThrow(/entity kind/);
  });

  it("rejects a def with no mesh key instead of drawing a placeholder", () => {
    const [first] = [...data.units.values()];
    const units = new Map([[first.id, { ...first, mesh: undefined }]]);
    expect(() => createShapeResolver({ structures: new Map(), units })).toThrow(
      new RegExp(first.id),
    );
  });
});
