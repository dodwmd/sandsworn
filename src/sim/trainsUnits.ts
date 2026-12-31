import type { StructureDef } from "../data/schema";

export function trainsUnits(def: StructureDef): boolean {
  return def.produces.length > 0;
}
