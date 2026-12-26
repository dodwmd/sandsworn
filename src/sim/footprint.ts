import { EntityKind, type DefLookup } from "./defs";
import type { Footprint } from "./fogSnapshot";
import type { World } from "./world";

export function footprintFor(world: World, id: number, defs: DefLookup): Footprint {
  const { def, kind } = world.store;
  if (kind[id] !== EntityKind.structure) return { w: 1, h: 1 };
  const structure = defs.structureAt(def[id]);
  if (!structure) throw new RangeError("structure entity has no structure def");
  return structure.footprint;
}
