import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { createEntityLayer } from "../render/entityLayer";
import { startRenderLoop } from "../render/loop";
import { createGameScene } from "../render/scene";
import type { Dispose } from "../ui/dom";
import type { LevelTerrain } from "./levelTerrain";
import { mountFogViews } from "./fogViews";
import type { ShapeResolver } from "./shapeResolver";
import { createSnapshotFeed, type SnapshotSource } from "./snapshotFeed";

const secondsNow = (): number => performance.now() / 1000;

export interface BattleHooks {
  readonly onFrameError: (error: unknown) => void;
  readonly snapshots: SnapshotSource;
  readonly shapeOf: ShapeResolver;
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
  const fogViews = mountFogViews(game.scene, level, () => feed.latest());
  let stopLoop: Dispose;
  try {
    stopLoop = startRenderLoop(engine, game.scene, {
      onFrame: (seconds) => {
        game.step(seconds);
        feed.step();
        fogViews.step();
      },
      onError: hooks.onFrameError,
    });
  } catch (error) {
    fogViews.dispose();
    feed.dispose();
    game.dispose();
    throw error;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopLoop();
    fogViews.dispose();
    feed.dispose();
    game.dispose();
  };
}
