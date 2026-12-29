import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { centerCamera } from "../render/camera";
import { cellAtScreen, createProjector } from "../render/scenePicking";
import type { GameScene } from "../render/scene";
import { createGhostLayer } from "../render/ghostLayer";
import { bindBattleInput, type BattleInputPorts } from "../ui/battleInput";
import type { PixelPoint } from "../ui/canvasPointer";
import type { ClickTarget } from "../ui/commands";
import { CONTROL_GUIDE } from "../ui/controlGuide";
import type { Dispose } from "../ui/dom";
import { mountHelpOverlay } from "../ui/helpOverlay";
import type { PlacementMode } from "../ui/placement";
import type { SelectionStore } from "../ui/selectionStore";
import {
  groundTargetAt,
  ownStructureIdAt,
  selectedUnitById,
  structureTargetAt,
  targetNear,
  unitScreenPoints,
  type PickingView,
} from "./battlePicking";
import { mountBattleMinimap } from "./battleMinimap";
import { createViewReporter } from "./minimapViewReporter";
import type { FrameView } from "./interp";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { LevelTerrain } from "./levelTerrain";
import { bindSellKeys } from "./sellControl";
import { mountSelectionFeedback } from "./selectionFeedback";
import { selectedStructureId } from "./structureSelection";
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
  readonly selection: SelectionStore;
  readonly isRefinery: (def: number) => boolean;
}

export interface ControlsDeps extends ControlsHooks {
  readonly engine: AbstractEngine;
  readonly canvas: HTMLCanvasElement;
  readonly game: GameScene;
  readonly level: LevelTerrain;
  readonly shapeOf: ShapeResolver;
  latest(): SnapshotMessage | undefined;
  frame(): FrameView | undefined;
}

export interface BattleControls {
  step(deltaSeconds: number): void;
  dispose: Dispose;
}

function viewOf(deps: ControlsDeps): PickingView | undefined {
  const snapshot = deps.latest();
  if (!snapshot) return undefined;
  const { engine, game, shapeOf, unitDefOf, isRefinery } = deps;
  return { snapshot, project: createProjector(game.scene, engine), shapeOf, unitDefOf, isRefinery };
}

function targetAt(deps: ControlsDeps, pixel: PixelPoint): ClickTarget | null {
  const view = viewOf(deps);
  const unit = view && targetNear(view, pixel);
  if (unit) return unit;
  const cell = cellAtScreen(deps.game.scene, pixel, deps.level);
  if (!cell) return null;
  return (view && structureTargetAt(view, cell)) ?? groundTargetAt(deps.level, cell);
}

function ownStructureAt(deps: ControlsDeps, pixel: PixelPoint): number | undefined {
  const view = viewOf(deps);
  const cell = view ? cellAtScreen(deps.game.scene, pixel, deps.level) : null;
  return view && cell ? ownStructureIdAt(view, cell, LOCAL_PLAYER) : undefined;
}

function isStructure(deps: ControlsDeps, id: number): boolean {
  const snapshot = deps.latest();
  return snapshot !== undefined && selectedStructureId(snapshot, [id]) !== undefined;
}

function structurePorts(
  deps: ControlsDeps,
): Pick<BattleInputPorts, "ownStructureAt" | "isStructure"> {
  return {
    ownStructureAt: (pixel) => ownStructureAt(deps, pixel),
    isStructure: (id) => isStructure(deps, id),
  };
}

function helpIsOpen(root: HTMLElement): boolean {
  return root.querySelector<HTMLElement>('[role="dialog"]')?.hidden === false;
}

function mountSellKeys(deps: ControlsDeps): Dispose {
  return bindSellKeys(
    {
      selection: deps.selection,
      latest: () => deps.latest(),
      submit: (commands) => {
        deps.commands.submit(commands);
      },
    },
    () => helpIsOpen(deps.root),
  );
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

export function mountBattleControls(deps: ControlsDeps): BattleControls {
  const minimap = mountBattleMinimap(
    deps.root,
    deps.level,
    (cell) => {
      centerCamera(deps.game.rts, cell);
    },
    deps.shapeOf,
  );
  const reportView = createViewReporter(deps.game.rts, deps.canvas, (corners) => {
    minimap.setView(corners);
  });
  const placement = mountPlacement(deps);
  const feedback = mountSelectionFeedback({ ...deps, scene: deps.game.scene });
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
    selection: deps.selection,
    onOrder: (command) => {
      feedback.ordered(command);
    },
    ...structurePorts(deps),
  });
  const stopSell = mountSellKeys(deps);
  const stopHelp = mountHelpOverlay(deps.root, CONTROL_GUIDE);
  return {
    step(deltaSeconds) {
      const snapshot = deps.latest();
      if (snapshot) minimap.update(snapshot);
      reportView();
      placement.control.step();
      feedback.step(deltaSeconds);
    },
    dispose() {
      stopHelp();
      stopSell();
      input.dispose();
      feedback.dispose();
      placement.dispose();
      minimap.dispose();
    },
  };
}
