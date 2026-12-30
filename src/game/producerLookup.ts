import { trainsUnits } from "../sim/trainsUnits";
import { createStructureLookup, type DefSource, type StructureLookup } from "./structureLookup";

export type ProducerLookup = StructureLookup;

export function createProducerLookup(source: DefSource): ProducerLookup {
  return createStructureLookup(source, trainsUnits);
}
