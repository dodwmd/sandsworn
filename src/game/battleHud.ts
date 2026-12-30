import { LOCAL_PLAYER } from "../shared/localPlayer";
import { element, type Dispose } from "../ui/dom";
import { helpIsOpen } from "../ui/helpState";
import { mountHudPanel, type HudPanel, type HudView } from "../ui/hudPanel";
import type { PlacementMode } from "../ui/placement";
import { mountProductionMenu, type ProductionMenu } from "../ui/productionMenu";
import { mountSelectionPanel, type SelectionPanelView } from "../ui/selectionPanel";
import { mountStructurePanel, type StructurePanelView } from "../ui/structurePanel";
import type { SelectionStore } from "../ui/selectionStore";
import { mountToast } from "../ui/toast";
import { bindBuildHotkeys } from "./buildHotkeys";
import { createPendingStructures, type PendingStructures } from "./pendingStructures";
import { producerFor, productionItems, type ProductionContext } from "./productionItems";
import type { GameCommand, HudRecord, SnapshotMessage } from "./protocol";
import { createHudNotice, type HudNoticeText } from "./hudNotice";
import { createReadyNotice } from "./readyNotice";
import { wasRejected } from "./rejectNotice";
import { clearSelectedRally } from "./rallyControl";
import { sellSelected } from "./sellControl";
import { selectionView } from "./selectionView";
import { structurePanelView } from "./structureSelection";
import { canAffordSlab, SLAB_ITEM_ID, slabItem } from "./slabItem";
import {
  firstReadyStructureId,
  readyStructure,
  structureFootprint,
  structureItems,
} from "./structureItems";
import type { SimClient } from "./simClient";
import type { UnitDefLookup } from "./unitDefLookup";

type HudSource = Pick<SimClient, "hud" | "onHud" | "onSnapshot">;

export interface BattleHudContext extends ProductionContext {
  readonly placement: PlacementMode;
  readonly selection: SelectionStore;
  readonly unitDefOf: UnitDefLookup;
  readonly slabCost: number;
  readonly sellRefundPercent: number;
  submit(commands: readonly GameCommand[]): void;
}

function nameOf(context: ProductionContext, def: number): string {
  const { defs } = context;
  return (defs.structureAt(def) ?? defs.unitAt(def))?.name ?? "Unknown";
}

function toView(hud: HudRecord, context: ProductionContext): HudView {
  const queue = hud.queue.map((entry) => ({
    id: entry.id,
    name: nameOf(context, entry.def),
    progress: entry.progress,
    ready: entry.ready,
  }));
  return { ...hud, queue };
}

function pickStructure(
  context: BattleHudContext,
  pending: PendingStructures,
  hud: HudRecord | undefined,
  structureId: string,
): void {
  if (structureId === SLAB_ITEM_ID) {
    context.placement.enterSlab();
    return;
  }
  const footprint = structureFootprint(context, structureId);
  if (hud && footprint && readyStructure(context, hud, structureId)) {
    context.placement.enterStructure(structureId, footprint);
    return;
  }
  if (pending.claim(structureId, hud)) {
    context.submit([{ type: "queueStructure", player: LOCAL_PLAYER, structureId }]);
  }
}

function placementIsStale(context: BattleHudContext, snapshot: SnapshotMessage): boolean {
  const { state } = context.placement;
  if (state.kind === "placingSlab") return !canAffordSlab(context.slabCost, snapshot.hud);
  return (
    state.kind === "placingStructure" && !readyStructure(context, snapshot.hud, state.structureId)
  );
}

function reenterRefusedStructure(context: BattleHudContext, snapshot: SnapshotMessage): void {
  const { placement } = context;
  const { state, lastPlaced } = placement;
  const refused =
    wasRejected(snapshot, LOCAL_PLAYER, "invalidTile") ||
    wasRejected(snapshot, LOCAL_PLAYER, "blocksRefineryDock");
  if (!refused || state.kind !== "idle") return;
  const footprint = lastPlaced === undefined ? undefined : structureFootprint(context, lastPlaced);
  if (lastPlaced !== undefined && footprint && readyStructure(context, snapshot.hud, lastPlaced)) {
    placement.enterStructure(lastPlaced, footprint);
  }
}

function keepPlacementHonest(context: BattleHudContext, snapshot: SnapshotMessage): void {
  if (placementIsStale(context, snapshot)) context.placement.cancel();
  else reenterRefusedStructure(context, snapshot);
}

function placeFirstReady(
  context: BattleHudContext,
  pending: PendingStructures,
  hud: HudRecord | undefined,
): void {
  const structureId = hud && firstReadyStructureId(context, hud);
  if (structureId !== undefined) pickStructure(context, pending, hud, structureId);
}

function placeSlab(context: BattleHudContext, hud: HudRecord | undefined): void {
  if (hud && canAffordSlab(context.slabCost, hud)) context.placement.enterSlab();
}

interface HudKeyParts {
  readonly context: BattleHudContext;
  readonly pending: PendingStructures;
  readonly structures: ProductionMenu;
  readonly root: HTMLElement;
  readonly hud: () => HudRecord | undefined;
}

function bindHudKeys({ context, pending, structures, root, hud }: HudKeyParts): Dispose {
  return bindBuildHotkeys(
    {
      focusList: () => {
        structures.focusNext();
      },
      placeReady: () => {
        placeFirstReady(context, pending, hud());
      },
      placeSlab: () => {
        placeSlab(context, hud());
      },
    },
    () => helpIsOpen(root),
  );
}

function mountStructureMenu(
  column: HTMLElement,
  context: BattleHudContext,
  pending: PendingStructures,
  hud: () => HudRecord | undefined,
): ProductionMenu {
  return mountProductionMenu(
    column,
    (structureId, clickDetail) => {
      if (clickDetail <= 1) pickStructure(context, pending, hud(), structureId);
    },
    "Structures",
    "ui-structures",
  );
}

function panelOf(context: BattleHudContext, snapshot: SnapshotMessage): SelectionPanelView {
  const { selection, unitDefOf, faction } = context;
  return selectionView(snapshot, selection.units, unitDefOf, faction).panel;
}

function structureOf(
  context: BattleHudContext,
  snapshot: SnapshotMessage,
): StructurePanelView | undefined {
  const { selection, defs, sellRefundPercent } = context;
  return structurePanelView(snapshot, selection, defs, sellRefundPercent);
}

interface SelectionPanels {
  update(snapshot: SnapshotMessage): void;
  dispose: Dispose;
}

function mountSelectionPanels(
  column: HTMLElement,
  context: BattleHudContext,
  latest: () => SnapshotMessage | undefined,
): SelectionPanels {
  const units = mountSelectionPanel(column);
  const ports = {
    selection: context.selection,
    latest,
    submit: (commands: readonly GameCommand[]) => {
      context.submit(commands);
    },
  };
  const structure = mountStructurePanel(
    column,
    () => {
      sellSelected(ports);
    },
    () => {
      clearSelectedRally(ports);
    },
  );
  return {
    update(snapshot) {
      units.update(panelOf(context, snapshot));
      structure.update(structureOf(context, snapshot));
    },
    dispose() {
      units.dispose();
      structure.dispose();
    },
  };
}

function showNotices(panel: HudPanel, { refusal, guidance }: HudNoticeText): void {
  panel.notify(refusal);
  panel.hint(guidance);
}

export function mountBattleHud(
  root: HTMLElement,
  source: HudSource,
  context: BattleHudContext,
): Dispose {
  let latest: SnapshotMessage | undefined;
  const notice = createHudNotice(LOCAL_PLAYER, context.unitDefOf);
  const readiness = createReadyNotice(context.defs, LOCAL_PLAYER);
  const pending = createPendingStructures(context);
  const column = element("div", "ui-side");
  root.append(column);
  const toast = mountToast(root);
  const selection = mountSelectionPanels(column, context, () => latest);
  const panel = mountHudPanel(column, (itemId) => {
    context.submit([{ type: "cancelQueue", player: LOCAL_PLAYER, itemId }]);
  });
  const menu = mountProductionMenu(column, (unitId) => {
    const producerId = latest && producerFor(context, latest.hud, latest, unitId);
    if (producerId === undefined) return;
    context.submit([{ type: "queueUnit", player: LOCAL_PLAYER, producerId, unitId }]);
  });
  const structures = mountStructureMenu(column, context, pending, () => latest?.hud);
  const showSelection = (): void => {
    if (latest) selection.update(latest);
  };
  const stopSelection = context.selection.subscribe(showSelection);
  const show = (hud: HudRecord): void => {
    panel.update(toView(hud, context));
  };
  const unsubscribeSnapshot = source.onSnapshot((snapshot) => {
    latest = snapshot;
    pending.observe(snapshot);
    keepPlacementHonest(context, snapshot);
    menu.update(productionItems(context, snapshot.hud, snapshot));
    structures.update([
      ...structureItems(context, snapshot.hud, snapshot),
      slabItem(context.slabCost, snapshot.hud),
    ]);
    showNotices(panel, notice.observe(snapshot));
    toast.show(readiness.observe(snapshot));
    showSelection();
  });
  const stopKeys = bindHudKeys({ context, pending, structures, root, hud: () => latest?.hud });
  if (source.hud) show(source.hud);
  const unsubscribe = source.onHud(show);
  return () => {
    unsubscribe();
    unsubscribeSnapshot();
    stopKeys();
    stopSelection();
    selection.dispose();
    menu.dispose();
    structures.dispose();
    panel.dispose();
    toast.dispose();
    column.remove();
  };
}
