import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { startRenderLoop } from "../render/loop";
import { createGameScene } from "../render/scene";
import type { Dispose } from "../ui/dom";
import type { LevelTerrain } from "./levelTerrain";

export function startBattleView(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  level: LevelTerrain,
  onFrameError: (error: unknown) => void,
): Dispose {
  const game = createGameScene({ engine, canvas, ...level });
  let stopLoop: Dispose;
  try {
    stopLoop = startRenderLoop(engine, game.scene, {
      onFrame: game.step,
      onError: onFrameError,
    });
  } catch (error) {
    game.dispose();
    throw error;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopLoop();
    game.dispose();
  };
}
