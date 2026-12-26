import { SHAPES } from "./fogFixture";

type Point = readonly [number, number];
type Side = "left" | "right" | "above" | "below";
type Probe = "edge" | "neighbour";

export interface FootprintCase {
  readonly name: string;
  readonly shape: keyof typeof SHAPES;
  readonly anchor: Point;
  readonly viewer: Point;
  readonly outside: Point;
  readonly expectedLit: readonly string[];
  readonly inView: boolean;
}

const SIGHT_RADIUS = 3;
const ANCHORS: readonly Point[] = [
  [12, 6],
  [6, 12],
  [12, 12],
];
const SIDES: readonly Side[] = ["left", "right", "above", "below"];
const PROBES: readonly Probe[] = ["edge", "neighbour"];
const STEP: Record<Side, Point> = { left: [-1, 0], right: [1, 0], above: [0, -1], below: [0, 1] };

const key = ([x, y]: Point): string => `${String(x)},${String(y)}`;

function offsetsAlong(length: number): number[] {
  return [...new Set([0, Math.floor((length - 1) / 2), length - 1])];
}

function edgeTile(
  side: Side,
  anchor: Point,
  shape: { w: number; h: number },
  along: number,
): Point {
  const [ax, ay] = anchor;
  if (side === "left") return [ax, ay + along];
  if (side === "right") return [ax + shape.w - 1, ay + along];
  if (side === "above") return [ax + along, ay];
  return [ax + along, ay + shape.h - 1];
}

function sideLength(side: Side, shape: { w: number; h: number }): number {
  return side === "left" || side === "right" ? shape.h : shape.w;
}

function stepFrom(tile: Point, side: Side, distance: number): Point {
  const [dx, dy] = STEP[side];
  return [tile[0] + dx * distance, tile[1] + dy * distance];
}

interface Placement {
  readonly name: keyof typeof SHAPES;
  readonly anchor: Point;
  readonly side: Side;
  readonly along: number;
}

function caseFor({ name, anchor, side, along }: Placement, probe: Probe): FootprintCase {
  const tile = edgeTile(side, anchor, SHAPES[name], along);
  const reach = probe === "edge" ? SIGHT_RADIUS : SIGHT_RADIUS + 1;
  const lit = probe === "edge";
  return {
    name: `${name} ${key(anchor)} ${side} +${String(along)} ${probe}`,
    shape: name,
    anchor,
    viewer: stepFrom(tile, side, reach),
    outside: stepFrom(tile, side, 1),
    expectedLit: lit ? [key(tile)] : [],
    inView: lit,
  };
}

function casesForShape(name: keyof typeof SHAPES, anchor: Point): FootprintCase[] {
  return SIDES.flatMap((side) =>
    offsetsAlong(sideLength(side, SHAPES[name])).flatMap((along) =>
      PROBES.map((probe) => caseFor({ name, anchor, side, along }, probe)),
    ),
  );
}

function generateFootprintCases(): FootprintCase[] {
  const names = Object.keys(SHAPES) as (keyof typeof SHAPES)[];
  return names.flatMap((name) => ANCHORS.flatMap((anchor) => casesForShape(name, anchor)));
}

export const footprintCases = generateFootprintCases();
