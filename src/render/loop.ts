import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Scene } from "@babylonjs/core/scene";
import { createFrameClock, monotonicNow, type NowMs } from "./frameClock";

type LoopEngine = Pick<AbstractEngine, "runRenderLoop" | "stopRenderLoop">;

export interface FrameHandlers {
  readonly onFrame: (deltaSeconds: number) => void;
  readonly onError: (error: unknown) => void;
}

export function startRenderLoop(
  engine: LoopEngine,
  scene: Scene,
  handlers: FrameHandlers,
  now: NowMs = monotonicNow,
): () => void {
  const tick = createFrameClock(now);
  const frame = (): void => {
    try {
      handlers.onFrame(tick());
      scene.render();
    } catch (error) {
      handlers.onError(error);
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
