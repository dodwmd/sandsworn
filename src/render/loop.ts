import type { Engine } from "@babylonjs/core/Engines/engine";
import type { Scene } from "@babylonjs/core/scene";

type LoopEngine = Pick<Engine, "runRenderLoop" | "stopRenderLoop">;

export function startRenderLoop(engine: LoopEngine, scene: Scene, onFrame: () => void): () => void {
  const frame = (): void => {
    onFrame();
    scene.render();
  };
  engine.runRenderLoop(frame);
  return () => {
    engine.stopRenderLoop(frame);
  };
}

export function bindResize(engine: Pick<Engine, "resize">): () => void {
  const onResize = (): void => {
    engine.resize();
  };
  window.addEventListener("resize", onResize);
  return () => {
    window.removeEventListener("resize", onResize);
  };
}
