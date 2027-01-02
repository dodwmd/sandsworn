import { LOCAL_PLAYER } from "../shared/localPlayer";
import { type Dispose } from "../ui/dom";
import { helpIsOpen } from "../ui/helpState";
import { mountHudPanel, type HudPanel, type HudView } from "../ui/hudPanel";
import type { PlacementMode } from "../ui/placement";
import { mountProductionMenu, type ProductionMenu } from "../ui/productionMenu";
import { mountSelectionPanel, type SelectionPanel } from "../ui/selectionPanel";
import {
  mountStructurePanel,
  type StructurePanel,
  type StructurePanelView,
} from "../ui/structurePanel";
import type { SelectionStore } from "../ui/selectionStore";
import { mountToast } from "../ui/toast";
import { bindBuildHotkeys } from "./buildHotkeys";
import { createPendingStructures, type PendingStructures } from "./pendingStructures";
import { cancelQueued, queueOnSelected } from "./producerControl";
import type { ProductionContext } from "./productionItems";
import type { GameCommand, HudRecord, SnapshotMessage } from "./protocol";
import { createHudNotice, type HudNotice, type HudNoticeText } from "./hudNotice";
import type { StormSchedule } from "../sim/storm";
import { mountStormHud, type StormHud } from "./stormHud";
import { mountSideColumn } from "../ui/sideColumn";
import { createProducerHint, type ProducerHint } from "./producerHint";
import { createReadyNotice } from "./readyNotice";
import { wasRejected } from "./rejectNotice";
import { clearSelectedRally } from "./rallyControl";
import { repairSelected } from "./repairControl";
import { sellSelected } from "./sellControl";
import { selectionPanelOf } from "./stormedSelection";
import { selectedTrainer, selectedStructureId, structurePanelView } from "./structureSelection";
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
  readonly stormSchedules: readonly StormSchedule[];
  submit(commands: readonly GameCommand[]): void;
}

function nameOf(context: ProductionContext, def: number): string {
  const { defs } = context;
  return (defs.structureAt(def) ?? defs.unitAt(def))?.name ?? "Unknown";
}

function toView(hud: HudRecord, context: ProductionContext, shownElsewhere?: number): HudView {
  const queue = hud.queue
    .filter((entry) => entry.producer !== shownElsewhere)
    .map((entry) => ({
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
  if (state.kind === "placingSlab") {
    return context.placement.stroke === undefined && !canAffordSlab(context.slabCost, snapshot.hud);
  }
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
  readonly structure: StructurePanel;
  readonly root: HTMLElement;
  readonly hud: () => HudRecord | undefined;
}

function bindHudKeys({ context, pending, structures, structure, root, hud }: HudKeyParts): Dispose {
  return bindBuildHotkeys(
    {
      focusList: () => {
        structures.focusNext();
      },
      focusUnits: () => {
        structure.focusUnits();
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
  top: HTMLElement,
  context: BattleHudContext,
  pending: PendingStructures,
  hud: () => HudRecord | undefined,
): ProductionMenu {
  return mountProductionMenu(
    top,
    (structureId, clickDetail) => {
      if (clickDetail <= 1) pickStructure(context, pending, hud(), structureId);
    },
    "Structures",
    "ui-structures",
  );
}

function structureOf(
  context: BattleHudContext,
  snapshot: SnapshotMessage,
): StructurePanelView | undefined {
  return structurePanelView(snapshot, context.selection, context, context.sellRefundPercent);
}

function mountStructureControls(
  slot: HTMLElement,
  context: BattleHudContext,
  latest: () => SnapshotMessage | undefined,
): StructurePanel {
  const submit = (commands: readonly GameCommand[]): void => {
    context.submit(commands);
  };
  const ports = { context, selection: context.selection, latest, submit };
  return mountStructurePanel(slot, {
    onSell: () => {
      sellSelected(ports);
    },
    onRepair: () => {
      repairSelected(ports);
    },
    onQueue: (unitId, shiftKey) => {
      queueOnSelected(ports, unitId, shiftKey);
    },
    onCancel: (itemId) => {
      cancelQueued(submit, itemId);
    },
    onClearRally: () => {
      clearSelectedRally(ports);
    },
  });
}

function cancelItem(context: BattleHudContext): (itemId: number) => void {
  return (itemId) => {
    cancelQueued((commands) => {
      context.submit(commands);
    }, itemId);
  };
}

function showNotices(panel: HudPanel, { refusal, guidance }: HudNoticeText): void {
  panel.notify(refusal);
  panel.hint(guidance);
}

function observeNotices(
  context: BattleHudContext,
  notice: HudNotice,
  producerHint: ProducerHint,
  snapshot: SnapshotMessage,
): HudNoticeText {
  const { refusal, guidance } = notice.observe(snapshot);
  const selected = selectedTrainer(snapshot, context.selection, context.defs) !== undefined;
  const trainHint = producerHint.observe(snapshot, selected);
  return { refusal, guidance: guidance || trainHint };
}

interface Panes {
  readonly units: SelectionPanel;
  readonly structure: StructurePanel;
  readonly panel: HudPanel;
  readonly storm: StormHud;
}

function createRefresh(
  context: BattleHudContext,
  { units, structure, panel, storm }: Panes,
  latest: () => SnapshotMessage | undefined,
): { show: (hud: HudRecord) => void; showSelection: () => void } {
  let latestHud: HudRecord | undefined;
  const show = (hud: HudRecord): void => {
    latestHud = hud;
    const snapshot = latest();
    const producerId = snapshot && selectedStructureId(snapshot, context.selection);
    panel.update(toView(hud, context, producerId));
  };
  const showSelection = (): void => {
    const snapshot = latest();
    if (!snapshot) return;
    units.update(selectionPanelOf(context, snapshot, storm.stormed()));
    structure.update(structureOf(context, snapshot));
    if (latestHud) show(latestHud);
  };
  return { show, showSelection };
}

export function mountBattleHud(
  root: HTMLElement,
  source: HudSource,
  context: BattleHudContext,
): Dispose {
  let latest: SnapshotMessage | undefined;
  const notice = createHudNotice(LOCAL_PLAYER, context.unitDefOf);
  const producerHint = createProducerHint(context.defs, LOCAL_PLAYER);
  const readiness = createReadyNotice(context.defs, LOCAL_PLAYER);
  const pending = createPendingStructures(context);
  const { column, top, slot } = mountSideColumn(root);
  const toast = mountToast(root);
  const storm = mountStormHud(root, context.stormSchedules, LOCAL_PLAYER);
  const units = mountSelectionPanel(slot);
  const panel = mountHudPanel(top, cancelItem(context));
  const structures = mountStructureMenu(top, context, pending, () => latest?.hud);
  const structure = mountStructureControls(slot, context, () => latest);
  const { show, showSelection } = createRefresh(
    context,
    { units, structure, panel, storm },
    () => latest,
  );
  const stopSelection = context.selection.subscribe(showSelection);
  const unsubscribeSnapshot = source.onSnapshot((snapshot) => {
    latest = snapshot;
    pending.observe(snapshot);
    keepPlacementHonest(context, snapshot);
    structures.update([
      ...structureItems(context, snapshot.hud, snapshot),
      slabItem(context.slabCost, snapshot.hud),
    ]);
    showNotices(panel, observeNotices(context, notice, producerHint, snapshot));
    toast.show(readiness.observe(snapshot));
    storm.observe(snapshot);
    showSelection();
  });
  const stopKeys = bindHudKeys({
    context,
    pending,
    structures,
    structure,
    root,
    hud: () => latest?.hud,
  });
  if (source.hud) show(source.hud);
  const unsubscribe = source.onHud(show);
  return () => {
    unsubscribe();
    unsubscribeSnapshot();
    stopKeys();
    stopSelection();
    units.dispose();
    structure.dispose();
    structures.dispose();
    panel.dispose();
    toast.dispose();
    storm.dispose();
    column.remove();
  };
}
