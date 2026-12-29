import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Scene } from "@babylonjs/core/scene";

const VOID_COLOR = new Color4(0.03, 0.03, 0.05, 1);

export function createRenderScene(engine: AbstractEngine): Scene {
  const scene = new Scene(engine);
  scene.clearColor = VOID_COLOR;
  scene.useRightHandedSystem = true;
  scene.preventDefaultOnPointerDown = false;
  scene.preventDefaultOnPointerUp = false;
  return scene;
}
