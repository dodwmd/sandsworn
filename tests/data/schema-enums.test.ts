import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { loadGameData } from "../../src/data/loader";
import {
  ArmourClassSchema,
  DamageTypeSchema,
  StoryBeatKindSchema,
  StructureDefSchema,
  StructureFunctionSchema,
  UnitClassSchema,
  UnitDefSchema,
  WeaponDefSchema,
  WeaponTargetSchema,
} from "../../src/data/schema";

describe("enums", () => {
  it("expose exactly the documented values", () => {
    expect(StructureFunctionSchema.options).toEqual([
      "yard",
      "power",
      "refinery",
      "barracks",
      "factory",
      "airpad",
      "turret",
      "special",
    ]);
    expect(UnitClassSchema.options).toEqual(["infantry", "vehicle", "harvester", "air", "worm"]);
    expect(StoryBeatKindSchema.options).toEqual(["briefing", "debrief-win", "debrief-lose"]);
    expect(WeaponTargetSchema.options).toEqual(["ground", "air", "structure"]);
  });
});

const shipped = loadGameData({ factions, structures, units, levels: [levels], story });
const [unit] = [...shipped.units.values()];
const [structure] = [...shipped.structures.values()];
const weapon = { damage: 10, range: 4000, cooldown: 20, targets: ["ground"] };

function withoutArmour(def: object): object {
  return Object.fromEntries(Object.entries(def).filter(([key]) => key !== "armour"));
}

describe("damage types and armour classes", () => {
  it("defines the classes once, as enums with several members", () => {
    expect(DamageTypeSchema.options.length).toBeGreaterThan(1);
    expect(ArmourClassSchema.options.length).toBeGreaterThan(1);
  });

  it("requires a damage type on a weapon", () => {
    expect(WeaponDefSchema.safeParse(weapon).success).toBe(false);
    const typed = { ...weapon, damageType: DamageTypeSchema.options[0] };
    expect(WeaponDefSchema.safeParse(typed).success).toBe(true);
  });

  it("rejects an unknown damage type", () => {
    expect(WeaponDefSchema.safeParse({ ...weapon, damageType: "plasma" }).success).toBe(false);
  });

  it("requires an armour class on units and structures", () => {
    const bareUnit = withoutArmour(unit);
    const bareStructure = withoutArmour(structure);
    expect(UnitDefSchema.safeParse(bareUnit).success).toBe(false);
    expect(StructureDefSchema.safeParse(bareStructure).success).toBe(false);
  });

  it("rejects an unknown armour class", () => {
    expect(UnitDefSchema.safeParse({ ...unit, armour: "adamant" }).success).toBe(false);
    expect(StructureDefSchema.safeParse({ ...structure, armour: "adamant" }).success).toBe(false);
  });

  it("gives every shipped weapon a damage type and every def an armour class", () => {
    const defs = [...shipped.units.values(), ...shipped.structures.values()];
    for (const def of defs) {
      expect(ArmourClassSchema.options).toContain(def.armour);
      if (def.weapon) expect(DamageTypeSchema.options).toContain(def.weapon.damageType);
    }
  });
});
