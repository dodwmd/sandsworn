import { LOCAL_PLAYER } from "../shared/localPlayer";
import { element, type Dispose } from "../ui/dom";
import { mountHudPanel, type HudView } from "../ui/hudPanel";
import type { PlacementMode } from "../ui/placement";
import { mountProductionMenu } from "../ui/productionMenu";
import { mountSelectionPanel } from "../ui/selectionPanel";
import type { SelectionStore } from "../ui/selectionStore";
import { producerFor, productionItems, type ProductionContext } from "./productionItems";
import type { GameCommand, HudRecord, SnapshotMessage } from "./protocol";
import { createRejectNotice, wasRejected } from "./rejectNotice";
import { selectionView } from "./selectionView";
import { readyStructure, structureFootprint, structureItems } from "./structureItems";
import type { SimClient } from "./simClient";
import type { UnitDefLookup } from "./unitDefLookup";

type HudSource = Pick<SimClient, "hud" | "onHud" | "onSnapshot">;

export interface BattleHudContext extends ProductionContext {
  readonly placement: PlacementMode;
  readonly selection: SelectionStore;
  readonly unitDefOf: UnitDefLookup;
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
  hud: HudRecord | undefined,
  structureId: string,
): void {
  const footprint = structureFootprint(context, structureId);
  if (hud && footprint && readyStructure(context, hud, structureId)) {
    context.placement.enterStructure(structureId, footprint);
    return;
  }
  context.submit([{ type: "queueStructure", player: LOCAL_PLAYER, structureId }]);
}

function keepPlacementHonest(context: BattleHudContext, snapshot: SnapshotMessage): void {
  const { placement } = context;
  const { state, lastPlaced } = placement;
  if (
    state.kind === "placingStructure" &&
    !readyStructure(context, snapshot.hud, state.structureId)
  ) {
    placement.cancel();
    return;
  }
  const refused = wasRejected(snapshot, LOCAL_PLAYER, "invalidTile");
  if (!refused || state.kind !== "idle") return;
  const footprint = lastPlaced === undefined ? undefined : structureFootprint(context, lastPlaced);
  if (lastPlaced !== undefined && footprint && readyStructure(context, snapshot.hud, lastPlaced)) {
    placement.enterStructure(lastPlaced, footprint);
  }
}

export function mountBattleHud(
  root: HTMLElement,
  source: HudSource,
  context: BattleHudContext,
): Dispose {
  let latest: SnapshotMessage | undefined;
  const notice = createRejectNotice(LOCAL_PLAYER);
  const column = element("div", "ui-side");
  root.append(column);
  const selected = mountSelectionPanel(column);
  const panel = mountHudPanel(column, (itemId) => {
    context.submit([{ type: "cancelQueue", player: LOCAL_PLAYER, itemId }]);
  });
  const menu = mountProductionMenu(column, (unitId) => {
    const producerId = latest && producerFor(context, latest.hud, latest, unitId);
    if (producerId === undefined) return;
    context.submit([{ type: "queueUnit", player: LOCAL_PLAYER, producerId, unitId }]);
  });
  const structures = mountProductionMenu(
    column,
    (structureId) => {
      pickStructure(context, latest?.hud, structureId);
    },
    "Structures",
    "ui-structures",
  );
  const showSelection = (): void => {
    if (latest)
      selected.update(selectionView(latest, context.selection.current, context.unitDefOf).panel);
  };
  const stopSelection = context.selection.subscribe(showSelection);
  const show = (hud: HudRecord): void => {
    panel.update(toView(hud, context));
  };
  const unsubscribeSnapshot = source.onSnapshot((snapshot) => {
    latest = snapshot;
    keepPlacementHonest(context, snapshot);
    menu.update(productionItems(context, snapshot.hud, snapshot));
    structures.update(structureItems(context, snapshot.hud, snapshot));
    panel.notify(notice.observe(snapshot));
    showSelection();
  });
  if (source.hud) show(source.hud);
  const unsubscribe = source.onHud(show);
  return () => {
    unsubscribe();
    unsubscribeSnapshot();
    stopSelection();
    selected.dispose();
    menu.dispose();
    structures.dispose();
    panel.dispose();
    column.remove();
  };
}
