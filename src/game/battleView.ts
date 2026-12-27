import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { createEntityLayer } from "../render/entityLayer";
import { startRenderLoop } from "../render/loop";
import { createGameScene } from "../render/scene";
import type { Dispose } from "../ui/dom";
import type { LevelTerrain } from "./levelTerrain";
import { meshKindOf } from "./meshKind";
import { createSnapshotFeed, type SnapshotSource } from "./snapshotFeed";

const secondsNow = (): number => performance.now() / 1000;

export interface BattleHooks {
  readonly onFrameError: (error: unknown) => void;
  readonly snapshots: SnapshotSource;
}

export function startBattleView(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  level: LevelTerrain,
  hooks: BattleHooks,
): Dispose {
  const game = createGameScene({ engine, canvas, ...level });
  const layer = createEntityLayer(game.scene, meshKindOf);
  const feed = createSnapshotFeed(hooks.snapshots, layer, secondsNow);
  let stopLoop: Dispose;
  try {
    stopLoop = startRenderLoop(engine, game.scene, {
      onFrame: (seconds) => {
        game.step(seconds);
        feed.step();
      },
      onError: hooks.onFrameError,
    });
  } catch (error) {
    feed.dispose();
    game.dispose();
    throw error;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopLoop();
    feed.dispose();
    game.dispose();
  };
}
