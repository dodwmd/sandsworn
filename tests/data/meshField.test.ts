import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { STRUCTURE_MESH_KINDS, UNIT_MESH_KINDS } from "../../src/data/meshKinds";
import { StructureDefSchema, UnitDefSchema } from "../../src/data/schema";

const data = loadGameData(rawGameContent);
const MESH_OF_FUNCTION: Record<string, string> = {
  yard: "yard",
  power: "power",
  refinery: "refinery",
  barracks: "barracks",
  factory: "factory",
  turret: "turret",
};
const MESH_OF_CLASS: Record<string, string> = {
  infantry: "infantry",
  harvester: "harvester",
  air: "lifter",
  worm: "wyrm",
};

describe("shipped mesh keys", () => {
  it("gives every structure a structure mesh matching its function", () => {
    for (const def of data.structures.values()) {
      expect(STRUCTURE_MESH_KINDS as readonly (string | undefined)[]).toContain(def.mesh);
      expect(def.mesh, def.id).toBe(MESH_OF_FUNCTION[def.function]);
    }
  });

  it("gives every unit a unit mesh, matching its class unless it is a vehicle", () => {
    for (const def of data.units.values()) {
      expect(UNIT_MESH_KINDS as readonly (string | undefined)[]).toContain(def.mesh);
      if (def.class !== "vehicle") expect(def.mesh, def.id).toBe(MESH_OF_CLASS[def.class]);
    }
  });

  it("gives the vehicles more than two distinct meshes", () => {
    const vehicles = [...data.units.values()].filter((def) => def.class === "vehicle");
    expect(new Set(vehicles.map((def) => def.mesh)).size).toBeGreaterThan(2);
  });
});

describe("mesh key schema", () => {
  const structure = data.structures.get("power");
  const unit = data.units.get("infantry");

  it("rejects a mesh from the other entity family", () => {
    expect(StructureDefSchema.safeParse({ ...structure, mesh: "tank" }).success).toBe(false);
    expect(UnitDefSchema.safeParse({ ...unit, mesh: "yard" }).success).toBe(false);
  });

  it("rejects an unknown mesh and accepts an absent one", () => {
    expect(UnitDefSchema.safeParse({ ...unit, mesh: "dragon" }).success).toBe(false);
    const { mesh: _mesh, ...bare } = { ...unit };
    expect(UnitDefSchema.safeParse(bare).success).toBe(true);
  });
});
