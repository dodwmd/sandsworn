import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { centerCamera } from "../render/camera";
import { cellAtScreen, createProjector } from "../render/scenePicking";
import type { GameScene } from "../render/scene";
import { createGhostLayer } from "../render/ghostLayer";
import { createSceneCursor } from "../render/sceneCursor";
import { bindBattleInput, type BattleInput, type BattleInputPorts } from "../ui/battleInput";
import type { PixelPoint } from "../ui/canvasPointer";
import type { SelectionAids } from "../ui/selectionAids";
import type { ClickTarget } from "../ui/commands";
import { CONTROL_GUIDE } from "../ui/controlGuide";
import type { Dispose } from "../ui/dom";
import { mountHelpOverlay } from "../ui/helpOverlay";
import { helpIsOpen } from "../ui/helpState";
import type { PlacementMode } from "../ui/placement";
import type { SelectionStore } from "../ui/selectionStore";
import {
  groundTargetAt,
  groupCentre,
  ownStructureIdAt,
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
import { bindIdleHarvesterKey } from "./idleHarvesterKey";
import { createViewReporter } from "./minimapViewReporter";
import type { FrameView } from "./interp";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { GlintLedger } from "./glintLedger";
import type { LevelTerrain } from "./levelTerrain";
import { mountHudRects, type HudBox, type HudRects } from "./hudRects";
import { createLastBuilt, type LastBuilt } from "./lastBuilt";
import { bindSellKeys } from "./sellControl";
import { mountSelectionFeedback, type SelectionFeedback } from "./selectionFeedback";
import { hoverTargetAt } from "./hoverTarget";
import { mountTip, type TipHooks } from "./tipMount";
import { createPlacementControl, type PlacementControl } from "./placementControl";
import type { GameCommand, SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import type { SnapshotSource } from "./snapshotFeed";
import { unitChangesOf } from "./unitChanges";
import type { UnitDefLookup } from "./unitDefLookup";

const HALF_CELL = 0.5;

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
  readonly tip: TipHooks;
}

export interface ControlsDeps extends ControlsHooks {
  readonly engine: AbstractEngine;
  readonly canvas: HTMLCanvasElement;
  readonly game: GameScene;
  readonly level: LevelTerrain;
  readonly glint: GlintLedger;
  readonly shapeOf: ShapeResolver;
  readonly snapshots: SnapshotSource;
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
  const ray = deps.game.scene.createPickingRay(
    pixel.sx,
    pixel.sy,
    null,
    deps.game.scene.activeCamera,
  );
  return view && ownStructureIdAt(view, ray, LOCAL_PLAYER);
}

function structurePorts(deps: ControlsDeps): Pick<BattleInputPorts, "ownStructureAt"> {
  return {
    ownStructureAt: (pixel) => ownStructureAt(deps, pixel),
  };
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

function mountIdleHarvesterKey(deps: ControlsDeps): Dispose {
  return bindIdleHarvesterKey({
    selection: deps.selection,
    unitDefOf: deps.unitDefOf,
    latest: () => deps.latest(),
    overlayOpen: () => helpIsOpen(deps.root),
    centre: (position) => {
      centerCamera(deps.game.rts, { x: position.x - HALF_CELL, y: position.y - HALF_CELL });
    },
  });
}

function visibleArea(deps: ControlsDeps, hud: HudRects): Viewport {
  const canvas = deps.canvas.getBoundingClientRect();
  return {
    left: 0,
    top: 0,
    right: canvas.width,
    bottom: canvas.height,
    covered: hud.boxes().map((box) => boundsOf(box, canvas)),
  };
}

function boundsOf(box: HudBox, origin: DOMRect): ScreenBounds {
  return {
    left: box.left - origin.left,
    top: box.top - origin.top,
    right: box.right - origin.left,
    bottom: box.bottom - origin.top,
  };
}

export function selectionAids(
  deps: ControlsDeps,
  lastBuilt: LastBuilt,
  hud: HudRects,
): SelectionAids {
  return {
    sameType(id) {
      const view = viewOf(deps);
      return view ? sameTypeOnScreen(view, id, visibleArea(deps, hud), LOCAL_PLAYER) : [];
    },
    lastBuilt: () => lastBuilt.latest(),
    focus(ids) {
      const view = viewOf(deps);
      const cell = view && groupCentre(view, ids);
      if (cell) centerCamera(deps.game.rts, cell);
    },
  };
}

interface InputParts {
  readonly placement: { readonly control: PlacementControl };
  readonly lastBuilt: LastBuilt;
  readonly feedback: SelectionFeedback;
  readonly hud: HudRects;
}

function bindInput(deps: ControlsDeps, parts: InputParts): BattleInput {
  const { placement, lastBuilt, feedback, hud } = parts;
  return bindBattleInput({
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
    cursor: createSceneCursor(deps.game.scene, deps.canvas),
    aids: selectionAids(deps, lastBuilt, hud),
    selection: deps.selection,
    onOrder: (command) => {
      feedback.ordered(command);
    },
    ...structurePorts(deps),
  });
}

function watchOwnUnits(deps: ControlsDeps, lastBuilt: LastBuilt, input: BattleInput): Dispose {
  return deps.snapshots.onSnapshot((snapshot) => {
    const changes = unitChangesOf(snapshot, LOCAL_PLAYER);
    lastBuilt.observe(changes);
    input.observe(changes);
  });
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
  const lastBuilt = createLastBuilt();
  const feedback = mountSelectionFeedback({ ...deps, scene: deps.game.scene });
  const hud = mountHudRects(deps.root);
  const input = bindInput(deps, { placement, lastBuilt, feedback, hud });
  const stopSell = mountSellKeys(deps);
  const stopIdleKey = mountIdleHarvesterKey(deps);
  const stopHelp = mountHelpOverlay(deps.root, CONTROL_GUIDE);
  const stopWatch = watchOwnUnits(deps, lastBuilt, input);
  const tip = mountTip({
    ...deps.tip,
    ...deps,
    hud,
    targetAt: (pixel) =>
      hoverTargetAt({ scene: deps.game.scene, level: deps.level, view: () => viewOf(deps) }, pixel),
    overlayOpen: () => helpIsOpen(deps.root),
  });
  return {
    step(deltaSeconds) {
      const snapshot = deps.latest();
      if (snapshot) minimap.update(snapshot);
      reportView();
      placement.control.step();
      feedback.step(deltaSeconds);
      tip.step();
    },
    dispose() {
      stopWatch();
      tip.dispose();
      hud.dispose();
      stopHelp();
      stopSell();
      stopIdleKey();
      input.dispose();
      feedback.dispose();
      placement.dispose();
      minimap.dispose();
    },
  };
}
