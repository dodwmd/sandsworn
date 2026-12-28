import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { centerCamera } from "../render/camera";
import { cellAtScreen, createProjector } from "../render/scenePicking";
import type { GameScene } from "../render/scene";
import { bindBattleInput } from "../ui/battleInput";
import type { PixelPoint } from "../ui/canvasPointer";
import type { ClickTarget, UnitCommand } from "../ui/commands";
import { CONTROL_GUIDE } from "../ui/controlGuide";
import type { Dispose } from "../ui/dom";
import { mountHelpOverlay } from "../ui/helpOverlay";
import {
  groundTargetAt,
  selectedUnitById,
  structureTargetAt,
  targetNear,
  unitScreenPoints,
  type PickingView,
} from "./battlePicking";
import { mountBattleMinimap } from "./battleMinimap";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import type { UnitDefLookup } from "./unitDefLookup";

interface CommandSink {
  submit(commands: readonly UnitCommand[]): void;
}

export interface ControlsHooks {
  readonly root: HTMLElement;
  readonly commands: CommandSink;
  readonly unitDefOf: UnitDefLookup;
}

export interface ControlsDeps extends ControlsHooks {
  readonly engine: AbstractEngine;
  readonly canvas: HTMLCanvasElement;
  readonly game: GameScene;
  readonly level: LevelTerrain;
  readonly shapeOf: ShapeResolver;
  latest(): SnapshotMessage | undefined;
}

export interface BattleControls {
  step(): void;
  dispose: Dispose;
}

function viewOf(deps: ControlsDeps): PickingView | undefined {
  const snapshot = deps.latest();
  if (!snapshot) return undefined;
  const { engine, game, shapeOf, unitDefOf } = deps;
  return { snapshot, project: createProjector(game.scene, engine), shapeOf, unitDefOf };
}

function targetAt(deps: ControlsDeps, pixel: PixelPoint): ClickTarget | null {
  const view = viewOf(deps);
  const unit = view && targetNear(view, pixel);
  if (unit) return unit;
  const cell = cellAtScreen(deps.game.scene, pixel, deps.level);
  if (!cell) return null;
  return (view && structureTargetAt(view, cell)) ?? groundTargetAt(deps.level, cell);
}

export function mountBattleControls(deps: ControlsDeps): BattleControls {
  const minimap = mountBattleMinimap(deps.root, deps.level, (cell) => {
    centerCamera(deps.game.rts, cell);
  });
  const input = bindBattleInput({
    player: LOCAL_PLAYER,
    canvas: deps.canvas,
    host: deps.root,
    unitPoints: () => {
      const view = viewOf(deps);
      return view ? unitScreenPoints(view) : [];
    },
    lookup: (id) => {
      const view = viewOf(deps);
      return view && selectedUnitById(view, id);
    },
    targetAt: (pixel) => targetAt(deps, pixel),
    submit: (commands) => {
      deps.commands.submit(commands);
    },
  });
  const stopHelp = mountHelpOverlay(deps.root, CONTROL_GUIDE);
  return {
    step() {
      const snapshot = deps.latest();
      if (snapshot) minimap.update(snapshot);
    },
    dispose() {
      stopHelp();
      input.dispose();
      minimap.dispose();
    },
  };
}
