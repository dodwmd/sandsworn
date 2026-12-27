import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { defsInIndexOrder, EntityKind } from "../../src/sim/defs";

const data = loadGameData(rawGameContent);
const ordered = defsInIndexOrder(data.structures, data.units);
const wireKind = (kind: "structure" | "unit"): number => EntityKind[kind];
const resolve = createShapeResolver(data);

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
    const custom = createShapeResolver({
      structures: new Map([
        [yard.id, yard],
        [wide.id, wide],
      ]),
      units: new Map(),
    });
    expect(custom(0, EntityKind.structure).key).not.toBe(custom(1, EntityKind.structure).key);
  });

  it("returns the same shape object for the same def", () => {
    expect(resolve(0, EntityKind.structure)).toBe(resolve(0, EntityKind.structure));
  });

  it("rejects a def index beyond the registry", () => {
    expect(() => resolve(ordered.length, EntityKind.unit)).toThrow(RangeError);
  });

  it("rejects a negative def index", () => {
    expect(() => resolve(-1, EntityKind.unit)).toThrow(RangeError);
  });

  it("rejects a wire kind that disagrees with the registry", () => {
    const unitIndex = ordered.findIndex((entry) => entry.kind === "unit");
    expect(() => resolve(unitIndex, EntityKind.structure)).toThrow(/entity kind/);
    expect(() => resolve(0, EntityKind.unit)).toThrow(/entity kind/);
  });

  it("rejects a def with no mesh key instead of drawing a placeholder", () => {
    const [first] = [...data.units.values()];
    const units = new Map([[first.id, { ...first, mesh: undefined }]]);
    expect(() => createShapeResolver({ structures: new Map(), units })).toThrow(
      new RegExp(first.id),
    );
  });
});
