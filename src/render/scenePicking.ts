import "@babylonjs/core/Culling/ray";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { rayGroundCell, type Cell } from "./picking";

export interface MapSize {
  width: number;
  height: number;
}

export interface ScreenPosition {
  sx: number;
  sy: number;
}

export function cellAtScreen(scene: Scene, screen: ScreenPosition, map: MapSize): Cell | null {
  scene.activeCamera?.getViewMatrix(true);
  const ray = scene.createPickingRay(screen.sx, screen.sy, null, scene.activeCamera);
  return rayGroundCell(ray.origin, ray.direction, map.width, map.height);
}

export function projectToScreen(
  scene: Scene,
  engine: AbstractEngine,
  worldX: number,
  worldZ: number,
): ScreenPosition | null {
  const camera = scene.activeCamera;
  if (!camera) return null;
  const world = new Vector3(worldX, 0, worldZ);
  const view = camera.getViewMatrix(true);
  if (Vector3.TransformCoordinates(world, view).z <= 0) return null;
  const width = engine.getRenderWidth();
  const height = engine.getRenderHeight();
  const transform = view.multiply(camera.getProjectionMatrix(true));
  const screen = Vector3.Project(
    world,
    Matrix.Identity(),
    transform,
    camera.viewport.toGlobal(width, height),
  );
  return { sx: screen.x, sy: screen.y };
}
