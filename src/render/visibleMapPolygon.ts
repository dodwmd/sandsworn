import { groundFootprint, type GroundPoint } from "./cameraFootprint";
import type { CameraBounds, CameraState } from "./cameraMath";

type Inside = (point: GroundPoint) => boolean;
type Crossing = (from: GroundPoint, to: GroundPoint) => GroundPoint;

interface Edge {
  readonly inside: Inside;
  readonly cross: Crossing;
}

function atX(x: number): Crossing {
  return (from, to) => ({ x, y: from.y + ((to.y - from.y) * (x - from.x)) / (to.x - from.x) });
}

function atY(y: number): Crossing {
  return (from, to) => ({ x: from.x + ((to.x - from.x) * (y - from.y)) / (to.y - from.y), y });
}

function mapEdges(bounds: CameraBounds): readonly Edge[] {
  return [
    { inside: (p) => p.x >= 0, cross: atX(0) },
    { inside: (p) => p.x <= bounds.width, cross: atX(bounds.width) },
    { inside: (p) => p.y >= 0, cross: atY(0) },
    { inside: (p) => p.y <= bounds.height, cross: atY(bounds.height) },
  ];
}

function clipAgainst(polygon: readonly GroundPoint[], edge: Edge): GroundPoint[] {
  const kept: GroundPoint[] = [];
  polygon.forEach((current, index) => {
    const previous = polygon[(index + polygon.length - 1) % polygon.length];
    if (edge.inside(current)) {
      if (!edge.inside(previous)) kept.push(edge.cross(previous, current));
      kept.push(current);
    } else if (edge.inside(previous)) {
      kept.push(edge.cross(previous, current));
    }
  });
  return kept;
}

export function visibleMapPolygon(
  state: CameraState,
  fov: number,
  aspect: number,
  bounds: CameraBounds,
): readonly GroundPoint[] {
  let polygon: GroundPoint[] = [...groundFootprint(state, fov, aspect)];
  for (const edge of mapEdges(bounds)) polygon = clipAgainst(polygon, edge);
  return polygon;
}
