import "@babylonjs/core/Culling/ray";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Scene } from "@babylonjs/core/scene";
import type { CameraBounds } from "./cameraMath";
import { rayGroundCell, type Cell, type Vec3 } from "./picking";

export interface CssPixelPosition {
  sx: number;
  sy: number;
}

interface GroundPosition {
  x: number;
  z: number;
}

export type GroundProjector = (point: GroundPosition) => CssPixelPosition | null;

const NEVER_VISIBLE: GroundProjector = () => null;

export interface ScreenRay {
  readonly origin: Vec3;
  readonly direction: Vec3;
}

export function rayAtScreen(scene: Scene, screen: CssPixelPosition): ScreenRay {
  const ray = scene.createPickingRay(screen.sx, screen.sy, null, scene.activeCamera);
  return { origin: ray.origin, direction: ray.direction };
}

export function cellAtScreen(
  scene: Scene,
  screen: CssPixelPosition,
  map: CameraBounds,
): Cell | null {
  const ray = scene.createPickingRay(screen.sx, screen.sy, null, scene.activeCamera);
  return rayGroundCell(ray.origin, ray.direction, map.width, map.height);
}

export function createProjector(scene: Scene, engine: AbstractEngine): GroundProjector {
  const camera = scene.activeCamera;
  return camera ? projectorFor(camera, engine) : NEVER_VISIBLE;
}

function projectorFor(camera: Camera, engine: AbstractEngine): GroundProjector {
  const viewMatrix = camera.getViewMatrix();
  const clip = viewMatrix.multiply(camera.getProjectionMatrix()).m;
  const renderHeight = engine.getRenderHeight();
  const port = camera.viewport.toGlobal(engine.getRenderWidth(), renderHeight);
  const top = renderHeight - port.y - port.height;
  const cssPerPixel = engine.getHardwareScalingLevel();

  return ({ x, z }) => {
    const w = x * clip[3] + z * clip[11] + clip[15];
    if (w <= 0) return null;
    const ndcX = (x * clip[0] + z * clip[8] + clip[12]) / w;
    const ndcY = (x * clip[1] + z * clip[9] + clip[13]) / w;
    const sx = (((ndcX + 1) / 2) * port.width + port.x) * cssPerPixel;
    const sy = (((1 - ndcY) / 2) * port.height + top) * cssPerPixel;
    return Number.isFinite(sx) && Number.isFinite(sy) ? { sx, sy } : null;
  };
}
