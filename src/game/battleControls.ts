import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { centerCamera } from "../render/camera";
import { cellAtScreen, createProjector } from "../render/scenePicking";
import type { GameScene } from "../render/scene";
import { createGhostLayer } from "../render/ghostLayer";
import { createSceneCursor } from "../render/sceneCursor";
import { bindBattleInput, type BattleInput, type BattleInputPorts } from "../ui/battleInput";
import type { SelectionAids } from "../ui/selectionAids";
import { CONTROL_GUIDE } from "../ui/controlGuide";
import type { Dispose } from "../ui/dom";
import { mountHelpOverlay } from "../ui/helpOverlay";
import { helpIsOpen } from "../ui/helpState";
import type { PlacementMode } from "../ui/placement";
import { createPlacementLabel } from "../ui/placementLabel";
import type { SelectionStore } from "../ui/selectionStore";
import {
  selectedUnitById,
  unitScreenPoints,
  type PickingView,
  type ScreenBounds,
  type Viewport,
} from "./battlePicking";
import { createSelectionAids } from "./selectionAidsPort";
import { mountBattleMinimap, type BattleMinimap } from "./battleMinimap";
import { bindIdleHarvesterKey } from "./idleHarvesterKey";
import { mountUnderAttackView } from "./underAttackView";
import { createViewReporter } from "./minimapViewReporter";
import type { FrameView } from "./interp";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { GlintLedger } from "./glintLedger";
import type { LevelTerrain } from "./levelTerrain";
import { HUD_COVER_SELECTORS, TIP_COVER_SELECTORS } from "./hudCover";
import { mountHudRects, type HudBox, type HudRects } from "./hudRects";
import { carriedCount } from "./carriedCount";
import { createOrderNotice, type OrderNotice } from "./orderNotice";
import { createLastBuilt, type LastBuilt } from "./lastBuilt";
import { defOfEntity } from "./structureSelection";
import { rallyCommand } from "./rallyControl";
import { bindRepairKeys } from "./repairControl";
import { bindSellKeys } from "./sellControl";
import { mountSelectionFeedback, type SelectionFeedback } from "./selectionFeedback";
import { clickTargetAt, hoverTargetAt, pickedEntityAt, type PixelTargeting } from "./pixelTargets";
import { mountTip, type TipHooks } from "./tipMount";
import { createPlacementControl, type PlacementControl } from "./placementControl";
import type { DefLookup } from "../sim/defs";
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
  readonly defs: DefLookup;
  readonly slabCost: number;
  readonly selection: SelectionStore;
  readonly isRefinery: (def: number) => boolean;
  readonly tip: TipHooks;
  readonly producesUnits: (def: number) => boolean;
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

function targeting(deps: ControlsDeps): PixelTargeting {
  return { scene: deps.game.scene, level: deps.level, view: () => viewOf(deps) };
}

function setRallyPort(deps: ControlsDeps): NonNullable<BattleInputPorts["setRally"]> {
  return (structureId, cell) => {
    const snapshot = deps.latest();
    const def = snapshot && defOfEntity(snapshot, structureId);
    if (def !== undefined && deps.producesUnits(def)) {
      deps.commands.submit([rallyCommand(structureId, cell)]);
    }
  };
}

function mountStructureKeys(deps: ControlsDeps): Dispose {
  const ports = {
    selection: deps.selection,
    latest: () => deps.latest(),
    submit: (commands: readonly GameCommand[]) => {
      deps.commands.submit(commands);
    },
  };
  const overlayOpen = (): boolean => helpIsOpen(deps.root);
  const stopSell = bindSellKeys(ports, overlayOpen);
  const stopRepair = bindRepairKeys(ports, overlayOpen);
  return () => {
    stopSell();
    stopRepair();
  };
}

function mountPlacement(deps: ControlsDeps): { control: PlacementControl; dispose: Dispose } {
  const ghost = createGhostLayer(deps.game.scene);
  const label = createPlacementLabel(deps.root, deps.canvas);
  const control = createPlacementControl({
    mode: deps.placement,
    level: deps.level,
    slabCost: deps.slabCost,
    ghost,
    label,
    view: () => {
      const snapshot = deps.latest();
      return snapshot && { snapshot, defs: deps.defs, unitDefOf: deps.unitDefOf };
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
      label.dispose();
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

function selectionAids(deps: ControlsDeps, lastBuilt: LastBuilt, hud: HudRects): SelectionAids {
  return createSelectionAids({
    view: () => viewOf(deps),
    area: () => visibleArea(deps, hud),
    centre: (cell) => {
      centerCamera(deps.game.rts, cell);
    },
    lastBuilt: () => lastBuilt.latest(),
  });
}

interface InputParts {
  readonly placement: { readonly control: PlacementControl };
  readonly lastBuilt: LastBuilt;
  readonly feedback: SelectionFeedback;
  readonly hud: HudRects;
  readonly orderNotice: OrderNotice;
}

function bindInput(deps: ControlsDeps, parts: InputParts): BattleInput {
  const { placement, lastBuilt, feedback, hud, orderNotice } = parts;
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
    targetAt: (pixel) => clickTargetAt(targeting(deps), pixel),
    entityAt: (pixel) => pickedEntityAt(targeting(deps), pixel),
    setRally: setRallyPort(deps),
    lift: {
      carrying: (lifterId) => {
        const snapshot = deps.latest();
        return snapshot !== undefined && carriedCount(snapshot, lifterId) > 0;
      },
      notice: (text) => {
        orderNotice.show(text);
      },
    },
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
  });
}

function watchOwnUnits(deps: ControlsDeps, lastBuilt: LastBuilt, input: BattleInput): Dispose {
  return deps.snapshots.onSnapshot((snapshot) => {
    const changes = unitChangesOf(snapshot, LOCAL_PLAYER);
    lastBuilt.observe(changes);
    input.observe(changes);
  });
}

function mountUnderAttack(deps: ControlsDeps, minimap: BattleMinimap): Dispose {
  return mountUnderAttackView({
    root: deps.root,
    snapshots: deps.snapshots,
    setPings: (cells) => {
      minimap.setPings(cells);
    },
    jumpTo: (cell) => {
      centerCamera(deps.game.rts, cell);
    },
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
  const stopUnderAttack = mountUnderAttack(deps, minimap);
  const placement = mountPlacement(deps);
  const lastBuilt = createLastBuilt();
  const feedback = mountSelectionFeedback({ ...deps, scene: deps.game.scene });
  const hud = mountHudRects(deps.root, HUD_COVER_SELECTORS);
  const tipHud = mountHudRects(deps.root, TIP_COVER_SELECTORS);
  const orderNotice = createOrderNotice(deps.root);
  const input = bindInput(deps, { placement, lastBuilt, feedback, hud, orderNotice });
  const stopStructureKeys = mountStructureKeys(deps);
  const stopIdleKey = mountIdleHarvesterKey(deps);
  const stopHelp = mountHelpOverlay(deps.root, CONTROL_GUIDE);
  const stopWatch = watchOwnUnits(deps, lastBuilt, input);
  const tip = mountTip({
    ...deps.tip,
    ...deps,
    hud: tipHud,
    targetAt: (pixel) => hoverTargetAt(targeting(deps), pixel),
    overlayOpen: () => helpIsOpen(deps.root),
  });
  return {
    step(deltaSeconds) {
      const snapshot = deps.latest();
      if (snapshot) minimap.update(snapshot);
      reportView();
      placement.control.step();
      feedback.step(deltaSeconds);
      orderNotice.step(deltaSeconds);
      tip.step();
    },
    dispose() {
      stopWatch();
      stopUnderAttack();
      tip.dispose();
      hud.dispose();
      tipHud.dispose();
      stopHelp();
      stopStructureKeys();
      stopIdleKey();
      input.dispose();
      orderNotice.dispose();
      feedback.dispose();
      placement.dispose();
      minimap.dispose();
    },
  };
}
