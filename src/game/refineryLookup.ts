import { createStructureLookup, type DefSource, type StructureLookup } from "./structureLookup";

export type RefineryLookup = StructureLookup;

export function createRefineryLookup(source: DefSource): RefineryLookup {
  return createStructureLookup(source, (def) => def.function === "refinery");
}
