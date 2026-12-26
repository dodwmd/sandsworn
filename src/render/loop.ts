import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Scene } from "@babylonjs/core/scene";

type LoopEngine = Pick<AbstractEngine, "runRenderLoop" | "stopRenderLoop" | "getDeltaTime">;

const MS_PER_SECOND = 1000;

export function startRenderLoop(
  engine: LoopEngine,
  scene: Scene,
  onFrame: (deltaSeconds: number) => void,
  onError: (error: unknown) => void,
): () => void {
  const frame = (): void => {
    try {
      onFrame(engine.getDeltaTime() / MS_PER_SECOND);
      scene.render();
    } catch (error) {
      onError(error);
    }
  };
  engine.runRenderLoop(frame);
  return () => {
    engine.stopRenderLoop(frame);
  };
}

export function bindResize(
  engine: Pick<AbstractEngine, "resize">,
  target: EventTarget = window,
): () => void {
  const onResize = (): void => {
    engine.resize();
  };
  target.addEventListener("resize", onResize);
  return () => {
    target.removeEventListener("resize", onResize);
  };
}
