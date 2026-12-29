import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { centerCamera } from "../render/camera";
import { cellAtScreen, createProjector } from "../render/scenePicking";
import type { GameScene } from "../render/scene";
import { createGhostLayer } from "../render/ghostLayer";
import { bindBattleInput } from "../ui/battleInput";
import type { PixelPoint } from "../ui/canvasPointer";
import type { SelectionAids } from "../ui/selectionAids";
import type { ClickTarget } from "../ui/commands";
import { CONTROL_GUIDE } from "../ui/controlGuide";
import type { Dispose } from "../ui/dom";
import { mountHelpOverlay } from "../ui/helpOverlay";
import type { PlacementMode } from "../ui/placement";
import {
  groundTargetAt,
  groupCentre,
  ownUnitIds,
  sameTypeOnScreen,
  selectedUnitById,
  structureTargetAt,
  targetNear,
  unitScreenPoints,
  type PickingView,
  type ScreenBounds,
  type Viewport,
} from "./battlePicking";
import { mountBattleMinimap } from "./battleMinimap";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { LevelTerrain } from "./levelTerrain";
import { createLastBuilt, type LastBuilt } from "./lastBuilt";
import { createPlacementControl, type PlacementControl } from "./placementControl";
import type { GameCommand, SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import type { UnitDefLookup } from "./unitDefLookup";

interface CommandSink {
  submit(commands: readonly GameCommand[]): void;
}

export interface ControlsHooks {
  readonly root: HTMLElement;
  readonly commands: CommandSink;
  readonly placement: PlacementMode;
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

function helpIsOpen(root: HTMLElement): boolean {
  return root.querySelector<HTMLElement>('[role="dialog"]')?.hidden === false;
}

function mountPlacement(deps: ControlsDeps): { control: PlacementControl; dispose: Dispose } {
  const ghost = createGhostLayer(deps.game.scene);
  const control = createPlacementControl({
    mode: deps.placement,
    level: deps.level,
    ghost,
    view: () => {
      const snapshot = deps.latest();
      return snapshot && { snapshot, shapeOf: deps.shapeOf, unitDefOf: deps.unitDefOf };
    },
    cellAt: (pixel) => cellAtScreen(deps.game.scene, pixel, deps.level),
    submit: (commands) => {
      deps.commands.submit(commands);
    },
  });
  return {
    control,
    dispose() {
      deps.placement.cancel();
      ghost.dispose();
    },
  };
}

function visibleArea(deps: ControlsDeps): Viewport {
  const canvas = deps.canvas.getBoundingClientRect();
  const panel = deps.root.querySelector(".ui-side")?.getBoundingClientRect();
  const covered = panel && panel.width > 0 ? boundsOf(panel, canvas) : undefined;
  return { left: 0, top: 0, right: canvas.width, bottom: canvas.height, covered };
}

function boundsOf(box: DOMRect, origin: DOMRect): ScreenBounds {
  return {
    left: box.left - origin.left,
    top: box.top - origin.top,
    right: box.right - origin.left,
    bottom: box.bottom - origin.top,
  };
}

function selectionAids(deps: ControlsDeps, lastBuilt: LastBuilt): SelectionAids {
  return {
    sameType(id) {
      const view = viewOf(deps);
      return view ? sameTypeOnScreen(view, id, visibleArea(deps), LOCAL_PLAYER) : [];
    },
    lastBuilt: () => lastBuilt.latest(),
    focus(ids) {
      const view = viewOf(deps);
      const cell = view && groupCentre(view, ids);
      if (cell) centerCamera(deps.game.rts, cell);
    },
  };
}

export function mountBattleControls(deps: ControlsDeps): BattleControls {
  const minimap = mountBattleMinimap(deps.root, deps.level, (cell) => {
    centerCamera(deps.game.rts, cell);
  });
  const placement = mountPlacement(deps);
  const lastBuilt = createLastBuilt();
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
    placement: placement.control,
    overlayOpen: () => helpIsOpen(deps.root),
    aids: selectionAids(deps, lastBuilt),
  });
  const stopHelp = mountHelpOverlay(deps.root, CONTROL_GUIDE);
  return {
    step() {
      const snapshot = deps.latest();
      if (snapshot) minimap.update(snapshot);
      const view = viewOf(deps);
      const own = view ? ownUnitIds(view, LOCAL_PLAYER) : undefined;
      if (own) {
        lastBuilt.observe(own);
        input.observe(own);
      }
      placement.control.step();
    },
    dispose() {
      stopHelp();
      input.dispose();
      placement.dispose();
      minimap.dispose();
    },
  };
}
