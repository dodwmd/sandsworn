import type { MeshKind } from "../render/meshes";
import { EntityKind } from "../sim/defs";

export function meshKindOf(kind: number): MeshKind {
  if (kind === EntityKind.unit) return "infantry";
  if (kind === EntityKind.structure) return "yard";
  throw new RangeError(`no mesh for entity kind ${String(kind)}`);
}
