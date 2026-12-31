import seatColorsJson from "../data/seatColors.json";
import { hexToRgb, loadSeatColors } from "../data/seatColors";
import { STRUCTURE_MESH_KINDS, type UNIT_MESH_KINDS } from "../data/meshKinds";

type UnitKind = (typeof UNIT_MESH_KINDS)[number];
type StructureKind = (typeof STRUCTURE_MESH_KINDS)[number];
export type MeshKind = UnitKind | StructureKind;

export interface MeshSpec {
  readonly positions: Float32Array;
  readonly indices: Uint16Array;
  readonly normals: Float32Array;
}

export interface Footprint {
  readonly w: number;
  readonly h: number;
}

type InfantryLimbRole = "leg" | "arm";

export interface InfantryLimb {
  readonly role: InfantryLimbRole;
  readonly side: 1 | -1;
  readonly firstVertex: number;
  readonly pivotHeight: number;
}

type Vec3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];

export interface BoundingBox {
  readonly min: Vec3;
  readonly max: Vec3;
}

type Axis = 0 | 1 | 2;
const AXES: readonly Axis[] = [0, 1, 2];
const NEXT_AXIS: Record<Axis, Axis> = { 0: 1, 1: 2, 2: 0 };

type Box = readonly [number, number, number, number, number, number];

export const NEUTRAL_OWNER = -1;
const DEFAULT_FOOTPRINT: Footprint = { w: 2, h: 2 };

export const NEUTRAL_COLOR: Rgb = [0.6, 0.6, 0.6];
const SEAT_COLORS = loadSeatColors(seatColorsJson);
export const FACTION_PALETTE: readonly Rgb[] = [
  hexToRgb(SEAT_COLORS.player),
  hexToRgb(SEAT_COLORS.enemy),
];

const FACES_PER_BOX = 6;
const VERTICES_PER_FACE = 4;
const CORNER_ORDER: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

const BOX_Y_MAX = 4;
const INFANTRY_LIMB_BOXES: readonly (readonly [InfantryLimbRole, Box])[] = [
  ["leg", [-0.14, 0, -0.07, -0.02, 0.4, 0.07]],
  ["leg", [0.02, 0, -0.07, 0.14, 0.4, 0.07]],
  ["arm", [-0.24, 0.42, -0.05, -0.15, 0.78, 0.05]],
  ["arm", [0.15, 0.42, -0.05, 0.24, 0.78, 0.05]],
];

const INFANTRY_BODY_BOXES: readonly Box[] = [
  [-0.14, 0.4, -0.09, 0.14, 0.8, 0.09],
  [-0.09, 0.8, -0.09, 0.09, 0.98, 0.09],
];

const INFANTRY_BOXES: readonly Box[] = [
  ...INFANTRY_LIMB_BOXES.map(([, box]) => box),
  ...INFANTRY_BODY_BOXES,
];

export const VERTICES_PER_BOX = FACES_PER_BOX * VERTICES_PER_FACE;

export const INFANTRY_LIMBS: readonly InfantryLimb[] = INFANTRY_LIMB_BOXES.map(
  ([role, box], index) => ({
    role,
    side: box[0] < 0 ? -1 : 1,
    firstVertex: index * VERTICES_PER_BOX,
    pivotHeight: box[BOX_Y_MAX],
  }),
);

const UNIT_BOXES: Record<UnitKind, readonly Box[]> = {
  infantry: INFANTRY_BOXES,
  buggy: [
    [-0.35, 0, -0.5, 0.35, 0.4, 0.5],
    [-0.2, 0.4, -0.1, 0.2, 0.6, 0.1],
  ],
  tank: [
    [-0.5, 0, -0.7, 0.5, 0.4, 0.7],
    [-0.3, 0.4, -0.3, 0.3, 0.65, 0.3],
    [-0.06, 0.5, 0.3, 0.06, 0.58, 1.0],
  ],
  artillery: [
    [-0.45, 0, -0.6, 0.45, 0.3, 0.6],
    [-0.1, 0.3, -0.5, 0.1, 0.9, 0.9],
  ],
  harvester: [
    [-0.45, 0, -0.6, 0.45, 0.5, 0.6],
    [-0.35, 0.5, -0.5, 0.35, 0.9, 0.1],
    [-0.15, 0.5, 0.1, 0.15, 0.7, 0.6],
  ],
  lifter: [
    [-0.6, 0, -0.4, 0.6, 0.35, 0.4],
    [-0.3, 0.35, -0.3, 0.3, 0.6, 0.3],
    [-0.9, 0.2, -0.1, 0.9, 0.25, 0.1],
  ],
  wyrm: [
    [-0.25, 0, -1.2, 0.25, 0.4, -0.4],
    [-0.3, 0, -0.4, 0.3, 0.5, 0.4],
    [-0.35, 0, 0.4, 0.35, 0.6, 1.2],
  ],
};

const SLAB_HEIGHT = 0.1;
const FOOTPRINT_SLAB: Box = [-0.5, 0, -0.5, 0.5, SLAB_HEIGHT, 0.5];

const STRUCTURE_BOXES: Record<StructureKind, readonly Box[]> = {
  power: [FOOTPRINT_SLAB, [-0.3, SLAB_HEIGHT, -0.3, 0.3, 0.8, 0.3]],
  refinery: [
    FOOTPRINT_SLAB,
    [-0.4, SLAB_HEIGHT, -0.4, 0.1, 0.7, 0.4],
    [0.15, SLAB_HEIGHT, -0.2, 0.4, 1.0, 0.2],
  ],
  barracks: [FOOTPRINT_SLAB, [-0.4, SLAB_HEIGHT, -0.3, 0.4, 0.6, 0.3]],
  factory: [
    FOOTPRINT_SLAB,
    [-0.45, SLAB_HEIGHT, -0.45, 0.45, 0.7, 0.45],
    [-0.1, 0.7, -0.1, 0.4, 1.2, 0.4],
  ],
  turret: [
    FOOTPRINT_SLAB,
    [-0.25, SLAB_HEIGHT, -0.25, 0.25, 0.5, 0.25],
    [-0.05, 0.5, -0.05, 0.05, 1.4, 0.45],
  ],
  yard: [
    FOOTPRINT_SLAB,
    [-0.35, SLAB_HEIGHT, -0.35, 0.35, 0.9, 0.35],
    [-0.15, 0.9, -0.15, 0.15, 1.6, 0.15],
  ],
};

function isStructure(kind: MeshKind): kind is StructureKind {
  return (STRUCTURE_MESH_KINDS as readonly string[]).includes(kind);
}

function scaleToFootprint(box: Box, footprint: Footprint): Box {
  const [x0, y0, z0, x1, y1, z1] = box;
  const { w: width, h: depth } = footprint;
  return [x0 * width, y0, z0 * depth, x1 * width, y1, z1 * depth];
}

export function partBoxes(
  kind: MeshKind,
  footprint: Footprint = DEFAULT_FOOTPRINT,
): readonly Box[] {
  if (!isStructure(kind)) return UNIT_BOXES[kind];
  return STRUCTURE_BOXES[kind].map((box) => scaleToFootprint(box, footprint));
}

function faceCorner(box: Box, axis: Axis, side: number, corner: readonly [number, number]): Vec3 {
  const low: Vec3 = [box[0], box[1], box[2]];
  const high: Vec3 = [box[3], box[4], box[5]];
  const pick = (a: Axis, useHigh: boolean): number => (useHigh ? high : low)[a];
  const u = NEXT_AXIS[axis];
  const v = NEXT_AXIS[u];
  const point: [number, number, number] = [0, 0, 0];
  point[axis] = pick(axis, side === 1);
  point[u] = pick(u, corner[0] === 1);
  point[v] = pick(v, corner[1] === 1);
  return point;
}

function appendFace(box: Box, axis: Axis, side: number, out: MeshBuffers): void {
  const corners = side === 1 ? CORNER_ORDER : [...CORNER_ORDER].reverse();
  const first = out.positions.length / 3;
  const normal: [number, number, number] = [0, 0, 0];
  normal[axis] = side === 1 ? 1 : -1;
  for (const corner of corners) {
    out.positions.push(...faceCorner(box, axis, side, corner));
    out.normals.push(...normal);
  }
  out.indices.push(first, first + 2, first + 1, first, first + 3, first + 2);
}

interface MeshBuffers {
  readonly positions: number[];
  readonly normals: number[];
  readonly indices: number[];
}

function appendBox(box: Box, out: MeshBuffers): void {
  for (const axis of AXES) {
    appendFace(box, axis, 0, out);
    appendFace(box, axis, 1, out);
  }
}

export function meshSpec(kind: MeshKind, footprint: Footprint = DEFAULT_FOOTPRINT): MeshSpec {
  const out: MeshBuffers = { positions: [], normals: [], indices: [] };
  for (const box of partBoxes(kind, footprint)) appendBox(box, out);
  return {
    positions: Float32Array.from(out.positions),
    indices: Uint16Array.from(out.indices),
    normals: Float32Array.from(out.normals),
  };
}

function axisExtent(positions: Float32Array, axis: Axis): readonly [number, number] {
  let low = Infinity;
  let high = -Infinity;
  for (const [i, value] of positions.entries()) {
    if (i % 3 !== axis) continue;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  return [low, high];
}

export function boundingBox(positions: Float32Array): BoundingBox {
  const [minX, maxX] = axisExtent(positions, 0);
  const [minY, maxY] = axisExtent(positions, 1);
  const [minZ, maxZ] = axisExtent(positions, 2);
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

export function ownerColor(owner: number): Rgb {
  if (owner < 0) return NEUTRAL_COLOR;
  return FACTION_PALETTE[owner % FACTION_PALETTE.length] ?? NEUTRAL_COLOR;
}
