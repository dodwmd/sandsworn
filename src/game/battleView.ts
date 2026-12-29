import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { centerCamera } from "../render/camera";
import { createEntityLayer } from "../render/entityLayer";
import { startRenderLoop } from "../render/loop";
import { createGameScene } from "../render/scene";
import type { Dispose } from "../ui/dom";
import {
  mountBattleControls,
  type BattleControls,
  type ControlsDeps,
  type ControlsHooks,
} from "./battleControls";
import type { LevelTerrain } from "./levelTerrain";
import { mountFogView } from "./fogView";
import { mountSlabView } from "./slabLedger";
import type { ShapeResolver } from "./shapeResolver";
import { createSnapshotFeed, type SnapshotSource } from "./snapshotFeed";

const secondsNow = (): number => performance.now() / 1000;

export interface BattleHooks {
  readonly focus: { readonly x: number; readonly y: number };
  readonly onFrameError: (error: unknown) => void;
  readonly snapshots: SnapshotSource;
  readonly shapeOf: ShapeResolver;
  readonly controls: ControlsHooks;
}

function mountOrRelease(deps: ControlsDeps, release: Dispose): BattleControls {
  try {
    return mountBattleControls(deps);
  } catch (error) {
    release();
    throw error;
  }
}

export function startBattleView(
  engine: AbstractEngine,
  canvas: HTMLCanvasElement,
  level: LevelTerrain,
  hooks: BattleHooks,
): Dispose {
  const game = createGameScene({ engine, canvas, ...level });
  centerCamera(game.rts, hooks.focus);
  const layer = createEntityLayer(game.scene);
  const feed = createSnapshotFeed(hooks.snapshots, layer, secondsNow, hooks.shapeOf);
  const stopSlabs = mountSlabView(hooks.snapshots, level, game);
  const release = (): void => {
    stopSlabs();
    feed.dispose();
    game.dispose();
  };
  const controls = mountOrRelease(
    {
      ...hooks.controls,
      engine,
      canvas,
      game,
      level,
      shapeOf: hooks.shapeOf,
      snapshots: hooks.snapshots,
      latest: () => feed.latest(),
      frame: () => feed.frame(),
    },
    release,
  );
  let stopLoop: Dispose;
  try {
    const fog = mountFogView(game.scene, level, () => feed.latest());
    stopLoop = startRenderLoop(engine, game.scene, {
      onFrame: (seconds) => {
        game.step(seconds);
        feed.step();
        controls.step(seconds);
        fog.step();
      },
      onError: hooks.onFrameError,
    });
  } catch (error) {
    controls.dispose();
    release();
    throw error;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopLoop();
    controls.dispose();
    release();
  };
}
