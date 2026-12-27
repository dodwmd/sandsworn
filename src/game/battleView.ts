import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { createEntityLayer } from "../render/entityLayer";
import { startRenderLoop } from "../render/loop";
import { createGameScene } from "../render/scene";
import type { Dispose } from "../ui/dom";
import { mountBattleControls, type BattleControls, type ControlsHooks } from "./battleControls";
import type { LevelTerrain } from "./levelTerrain";
import type { ShapeResolver } from "./shapeResolver";
import { createSnapshotFeed, type SnapshotSource } from "./snapshotFeed";

const secondsNow = (): number => performance.now() / 1000;

export interface BattleHooks {
  readonly onFrameError: (error: unknown) => void;
  readonly snapshots: SnapshotSource;
  readonly shapeOf: ShapeResolver;
  readonly controls: ControlsHooks;
}

export function startBattleView(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  level: LevelTerrain,
  hooks: BattleHooks,
): Dispose {
  const game = createGameScene({ engine, canvas, ...level });
  const layer = createEntityLayer(game.scene);
  const feed = createSnapshotFeed(hooks.snapshots, layer, secondsNow, hooks.shapeOf);
  let controls: BattleControls | undefined;
  let stopLoop: Dispose;
  try {
    const mounted = mountBattleControls({
      ...hooks.controls,
      engine,
      canvas,
      game,
      level,
      shapeOf: hooks.shapeOf,
      latest: feed.latest,
    });
    controls = mounted;
    stopLoop = startRenderLoop(engine, game.scene, {
      onFrame: (seconds) => {
        game.step(seconds);
        feed.step();
        mounted.step();
      },
      onError: hooks.onFrameError,
    });
  } catch (error) {
    controls?.dispose();
    feed.dispose();
    game.dispose();
    throw error;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopLoop();
    controls?.dispose();
    feed.dispose();
    game.dispose();
  };
}
