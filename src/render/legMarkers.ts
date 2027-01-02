import { Color4 } from "@babylonjs/core/Maths/math.color";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  reserveInstances,
  scaleInstance,
  writeInstance,
  writeStrip,
  type Strip,
} from "./overlayBatch";
import { ringGeometry } from "./ringGeometry";

export interface LegMarkers {
  begin(stops: number): void;
  path(x: number, z: number): void;
  stop(x: number, z: number, ring: boolean): void;
  end(): void;
  dispose(): void;
}

const LEG_COLOUR = new Color4(0.45, 0.78, 0.95, 1);
const RING_SCALE = 0.75;
const STRIP_WIDTH = 0.08;
const STRIP_LIFT = 0.06;

function stripGeometry(): VertexData {
  const data = new VertexData();
  data.positions = [
    0,
    STRIP_LIFT,
    -0.5,
    1,
    STRIP_LIFT,
    -0.5,
    1,
    STRIP_LIFT,
    0.5,
    0,
    STRIP_LIFT,
    0.5,
  ];
  data.indices = [0, 1, 2, 0, 2, 3];
  data.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  return data;
}

export function createLegMarkers(scene: Scene): LegMarkers {
  const rings = createOverlayBatch(scene, "leg-markers", ringGeometry(), LEG_COLOUR);
  const strips = createOverlayBatch(scene, "leg-strips", stripGeometry(), LEG_COLOUR);
  rings.mesh.alwaysSelectAsActiveMesh = true;
  strips.mesh.alwaysSelectAsActiveMesh = true;
  const segment: Strip = { fromX: 0, fromZ: 0, toX: 0, toZ: 0 };
  let ringCount = 0;
  let stripCount = 0;
  return {
    begin(stops) {
      reserveInstances(rings, stops);
      reserveInstances(strips, stops);
      ringCount = 0;
      stripCount = 0;
    },
    path(x, z) {
      segment.toX = x;
      segment.toZ = z;
    },
    stop(x, z, ring) {
      segment.fromX = segment.toX;
      segment.fromZ = segment.toZ;
      segment.toX = x;
      segment.toZ = z;
      writeStrip(strips, stripCount++, segment, STRIP_WIDTH);
      if (!ring) return;
      writeInstance(rings, ringCount, x, z);
      scaleInstance(rings, ringCount++, RING_SCALE);
    },
    end() {
      publishInstances(rings, ringCount, false);
      publishInstances(strips, stripCount, false);
    },
    dispose() {
      disposeOverlayBatch(rings);
      disposeOverlayBatch(strips);
    },
  };
}
