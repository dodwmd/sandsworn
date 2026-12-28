import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Scene } from "@babylonjs/core/scene";

export function createRenderScene(engine: AbstractEngine): Scene {
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.preventDefaultOnPointerDown = false;
  scene.preventDefaultOnPointerUp = false;
  return scene;
}
