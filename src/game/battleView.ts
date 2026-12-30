import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { frameCamera } from "../render/camera";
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
import { mountGroundView } from "./groundView";
import type { LevelTerrain } from "./levelTerrain";
import { mountFireView } from "./fireView";
import { mountFogView } from "./fogView";
import type { ShapeResolver } from "./shapeResolver";
import { createSnapshotFeed, type SnapshotSource } from "./snapshotFeed";

const secondsNow = (): number => performance.now() / 1000;

export interface BattleHooks {
  readonly glintFull: Int32Array;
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
  frameCamera(game.rts, hooks.focus);
  const layer = createEntityLayer(game.scene);
  const feed = createSnapshotFeed(hooks.snapshots, layer, secondsNow, hooks.shapeOf);
  const ground = mountGroundView(game, level, hooks.snapshots, hooks.glintFull);
  const fire = mountFireView(hooks.snapshots, game.scene);
  const release = (): void => {
    fire.dispose();
    ground.dispose();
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
      glint: ground.glint,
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
        fire.step(seconds);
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
