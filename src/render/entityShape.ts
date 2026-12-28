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

export function shapeCentre(
  shape: EntityShape,
  x: number,
  y: number,
): { readonly x: number; readonly y: number } {
  return { x: x + (shape.footprint?.w ?? 0) / 2, y: y + (shape.footprint?.h ?? 0) / 2 };
}
