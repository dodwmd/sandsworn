import type { Footprint, MeshKind } from "./meshes";

export interface EntityShape {
  readonly mesh: MeshKind;
  readonly footprint: Footprint | undefined;
  readonly key: string;
}

export function entityShape(mesh: MeshKind, footprint?: Footprint): EntityShape {
  const key = footprint ? `${mesh}-${String(footprint.w)}x${String(footprint.h)}` : mesh;
  return { mesh, footprint, key };
}
