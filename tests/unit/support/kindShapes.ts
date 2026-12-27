import { entityShape, type EntityShape } from "../../../src/render/entityShape";
import { EntityKind } from "../../../src/sim/defs";

const INFANTRY = entityShape("infantry");
const YARD = entityShape("yard", { w: 3, h: 3 });

export const shapeByWireKind = (_def: number, kind: number): EntityShape =>
  kind === EntityKind.unit ? INFANTRY : YARD;

export const SHAPES_BY_INDEX: readonly EntityShape[] = [
  entityShape("infantry"),
  entityShape("tank"),
  entityShape("refinery"),
];

export const shapeByIndex = (_def: number, kind: number): EntityShape =>
  SHAPES_BY_INDEX[kind] ?? INFANTRY;
