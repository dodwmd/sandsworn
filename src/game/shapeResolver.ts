import type { StructureDef, UnitDef } from "../data/schema";
import { entityShape, type EntityShape } from "../render/entityShape";
import { defsInIndexOrder, EntityKind, type OrderedDef } from "../sim/defs";

export type ShapeResolver = (def: number, kind: number) => EntityShape;

interface DefSource {
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

interface Resolved {
  readonly wireKind: number;
  readonly shape: EntityShape;
}

function resolveEntry(entry: OrderedDef<StructureDef, UnitDef>): Resolved {
  const { mesh, id } = entry.def;
  if (mesh === undefined) throw new Error(`def ${id} has no mesh key`);
  if (entry.kind === "unit") return { wireKind: EntityKind.unit, shape: entityShape(mesh) };
  const shape = entityShape(mesh, entry.def.footprint);
  return { wireKind: EntityKind.structure, shape };
}

export function createShapeResolver(source: DefSource): ShapeResolver {
  const resolved = defsInIndexOrder(source.structures, source.units).map(resolveEntry);
  return (def, kind) => {
    const entry = def < 0 ? undefined : resolved.at(def);
    if (!entry) throw new RangeError(`no mesh for def index ${String(def)}`);
    if (entry.wireKind !== kind) {
      throw new RangeError(`def ${String(def)} does not match entity kind ${String(kind)}`);
    }
    return entry.shape;
  };
}
