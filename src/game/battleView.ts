import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { createEntityLayer } from "../render/entityLayer";
import { startRenderLoop } from "../render/loop";
import { createGameScene } from "../render/scene";
import type { Dispose } from "../ui/dom";
import type { LevelTerrain } from "./levelTerrain";
import { mountFogViews, type FogViews } from "./fogViews";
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
  let fogViews: FogViews | undefined;
  const release = (): void => {
    fogViews?.dispose();
    feed.dispose();
    game.dispose();
  };
  let stopLoop: Dispose;
  try {
    const mounted = mountFogViews(game.scene, level, () => feed.latest());
    fogViews = mounted;
    stopLoop = startRenderLoop(engine, game.scene, {
      onFrame: (seconds) => {
        game.step(seconds);
        feed.step();
        mounted.step();
      },
      onError: hooks.onFrameError,
    });
  } catch (error) {
    release();
    throw error;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopLoop();
    release();
  };
}
