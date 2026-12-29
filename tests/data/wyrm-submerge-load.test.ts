import { describe, expect, it } from "vitest";
import units from "../../src/data/units.json";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";

type Field = "submergeTicks" | "respawnMinPlayerDistance";

function contentWith(field: Field, value: number): unknown {
  const patched = units.map((unit) =>
    unit.id === "sandwyrm" && unit.wyrm
      ? { ...unit, wyrm: { ...unit.wyrm, [field]: value } }
      : unit,
  );
  return { ...(rawGameContent as object), units: patched };
}

const bounds: readonly [Field, number, number][] = [
  ["submergeTicks", 1, 12_000],
  ["respawnMinPlayerDistance", 0, 1024],
];

describe("loading the wyrm submerge fields", () => {
  it.each(bounds)("accepts %s at both bounds", (field, low, high) => {
    for (const value of [low, high]) {
      const loaded = loadGameData(contentWith(field, value));
      expect(loaded.units.get("sandwyrm")?.wyrm?.[field]).toBe(value);
    }
  });

  it.each(bounds)("rejects %s one past each bound", (field, low, high) => {
    for (const value of [low - 1, high + 1]) {
      expect(() => loadGameData(contentWith(field, value))).toThrow(field);
    }
  });
});
