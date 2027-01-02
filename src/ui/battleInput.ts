import { boxSelect, isDragBox, type ScreenPoint, type ScreenRect } from "../render/picking";
import { DISMISS_KEY } from "./bindings";
import {
  bindCanvasPointer,
  type OrderModifiers,
  type PixelPoint,
  type PointerHandlers,
} from "./canvasPointer";
import {
  contextOrder,
  QUEUE_SKIPPED_NOTICE,
  resolveSelection,
  skippedFromQueue,
  type ClickTarget,
  type SelectedUnit,
  type UnitCommand,
} from "./commands";
import type { Dispose } from "./dom";
import { bindHotkeys } from "./hotkeys";
import { withLiftOrders, type LiftPorts } from "./liftInput";
import { bindOrderKeys, type OrderKeyPorts } from "./orderKeys";
import { withRallyOrders, type RallyPorts } from "./rallyInput";
import { routePlacement, type PlacementPorts } from "./placementInput";
import { applyPick, type PickModifiers } from "./selection";
import { bindSelectionAids, type BoundAids, type SelectionAids } from "./selectionAids";
import { createSelectionBox } from "./selectionBox";
import { SelectionStore } from "./selectionStore";
import { withStructureSelection, type StructurePickPorts } from "./structurePick";
import type { UnitChanges } from "./unitChanges";

export interface BattleInputPorts {
  readonly player: number;
  readonly canvas: HTMLElement;
  readonly host: HTMLElement;
  unitPoints(): readonly ScreenPoint[];
  lookup(id: number): SelectedUnit | undefined;
  targetAt(point: PixelPoint): ClickTarget | null;
  submit(commands: readonly UnitCommand[]): void;
  readonly placement?: PlacementPorts;
  readonly overlayOpen?: () => boolean;
  readonly cursor: OrderKeyPorts["cursor"];
  readonly aids?: SelectionAids;
  readonly selection?: SelectionStore;
  readonly onOrder?: (command: UnitCommand) => void;
  readonly entityAt?: StructurePickPorts["entityAt"];
  readonly setRally?: RallyPorts["setRally"];
  readonly lift?: LiftPorts;
  readonly notice?: (text: string) => void;
}

export interface BattleInput {
  selection(): readonly number[];
  observe(changes: UnitChanges): void;
  dispose: Dispose;
}

function cancelPlacement({ placement, overlayOpen }: BattleInputPorts): void {
  if (overlayOpen?.() === true) return;
  if (placement?.active() === true) placement.cancel();
}

function withOwnStructures(
  pointer: PointerHandlers,
  store: SelectionStore,
  ports: BattleInputPorts,
): PointerHandlers {
  const { entityAt } = ports;
  if (!entityAt) return pointer;
  return withStructureSelection(pointer, store, { player: ports.player, entityAt });
}

function withRally(
  pointer: PointerHandlers,
  store: SelectionStore,
  ports: BattleInputPorts,
): PointerHandlers {
  const { setRally } = ports;
  if (!setRally) return pointer;
  return withRallyOrders(pointer, store, { targetAt: (point) => ports.targetAt(point), setRally });
}

function withLift(
  pointer: PointerHandlers,
  ports: BattleInputPorts,
  liveSelection: () => SelectedUnit[],
  send: (command: UnitCommand | undefined) => void,
): PointerHandlers {
  const { lift } = ports;
  if (!lift) return pointer;
  return withLiftOrders(pointer, {
    ...lift,
    player: ports.player,
    liveSelection,
    targetAt: (point) => ports.targetAt(point),
    send,
  });
}

function orderKeyPorts(
  ports: BattleInputPorts,
  liveSelection: () => SelectedUnit[],
  send: (command: UnitCommand | undefined) => void,
): OrderKeyPorts {
  return {
    cursor: ports.cursor,
    player: ports.player,
    liveSelection,
    targetAt: (point) => ports.targetAt(point),
    send,
    notice: ports.notice,
    placementActive: () => ports.placement?.active() === true,
    onPlacementStart: (listener) => ports.placement?.onStart(listener) ?? (() => undefined),
    overlayOpen: () => ports.overlayOpen?.() === true,
  };
}

function bindAids(ports: BattleInputPorts, store: SelectionStore): BoundAids | undefined {
  return (
    ports.aids &&
    bindSelectionAids(
      ports.aids,
      {
        current: () => store.units,
        alive: (ids) =>
          resolveSelection(ids, (id) => ports.lookup(id))
            .filter((unit) => unit.owner === ports.player)
            .map((unit) => unit.id),
        replace: (ids) => {
          store.set(ids);
        },
      },
      window,
    )
  );
}

function sameTypePick(ports: BattleInputPorts, point: PixelPoint): readonly number[] {
  const target = ports.targetAt(point);
  if (target?.kind !== "entity" || target.owner !== ports.player) return [];
  return ports.aids?.sameType(target.id) ?? [];
}

function pickedIn(ports: BattleInputPorts, rect: ScreenRect): readonly number[] {
  if (isDragBox(rect) || !ports.entityAt) {
    return boxSelect(ports.unitPoints(), rect, { owner: ports.player });
  }
  const hit = ports.entityAt({ sx: (rect.x0 + rect.x1) / 2, sy: (rect.y0 + rect.y1) / 2 });
  return hit?.owner === ports.player && !hit.structure ? [hit.id] : [];
}

function addsNothing(picked: readonly number[], modifiers: PickModifiers): boolean {
  return picked.length === 0 && (modifiers.shift || modifiers.ctrl);
}

function markLoadedLifter(ports: BattleInputPorts, unit: SelectedUnit): SelectedUnit {
  const loaded = unit.lifts && ports.lift?.carrying(unit.id) === true;
  return loaded ? { ...unit, cannotQueue: true } : unit;
}

function liveSelectionOf(ports: BattleInputPorts, store: SelectionStore): () => SelectedUnit[] {
  return () => {
    const alive = resolveSelection(store.units, (id) => ports.lookup(id));
    if (alive.length !== store.units.length) store.set(alive.map((unit) => unit.id));
    return alive.map((unit) => markLoadedLifter(ports, unit));
  };
}

function sender(ports: BattleInputPorts): (command: UnitCommand | undefined) => void {
  return (command) => {
    if (!command) return;
    ports.submit([command]);
    ports.onOrder?.(command);
  };
}

interface OrderSink {
  readonly liveSelection: () => SelectedUnit[];
  readonly send: (command: UnitCommand | undefined) => void;
}

function orderAt(
  ports: BattleInputPorts,
  { liveSelection, send }: OrderSink,
  point: PixelPoint,
  modifiers: OrderModifiers | undefined,
): void {
  const target = ports.targetAt(point);
  if (!target) return;
  const selection = liveSelection();
  const command = contextOrder(selection, target, ports.player, modifiers?.shift === true);
  send(command);
  if (skippedFromQueue(selection, command, ports.player)) {
    ports.notice?.(QUEUE_SKIPPED_NOTICE);
  }
}

export function bindBattleInput(ports: BattleInputPorts): BattleInput {
  const store = ports.selection ?? new SelectionStore();
  const box = createSelectionBox(ports.host, ports.canvas);
  const liveSelection = liveSelectionOf(ports, store);
  const send = sender(ports);
  const pointer: PointerHandlers = {
    preview: (rect) => {
      if (rect) box.show(rect);
      else box.hide();
    },
    select: (rect, modifiers) => {
      const picked = pickedIn(ports, rect);
      if (!addsNothing(picked, modifiers)) store.set(applyPick(store.units, picked, modifiers));
    },
    doubleClick: (point, modifiers) => {
      const picked = sameTypePick(ports, point);
      if (picked.length > 0) store.set(applyPick(store.units, picked, modifiers));
    },
    order: (point, modifiers) => {
      orderAt(ports, { liveSelection, send }, point, modifiers);
    },
  };
  const lifting = withLift(pointer, ports, liveSelection, send);
  const picking = withRally(withOwnStructures(lifting, store, ports), store, ports);
  const orderKeys = bindOrderKeys(orderKeyPorts(ports, liveSelection, send));
  const stopPointer = bindCanvasPointer(
    ports.canvas,
    orderKeys.route(ports.placement ? routePlacement(picking, ports.placement) : picking),
  );
  const stopHotkeys = bindHotkeys(
    window,
    new Map([
      [
        DISMISS_KEY,
        () => {
          cancelPlacement(ports);
        },
      ],
    ]),
  );
  const stopAids = bindAids(ports, store);
  return {
    selection: () => store.units,
    observe: (changes) => {
      store.observe(changes);
      stopAids?.observe(changes);
    },
    dispose() {
      stopAids?.dispose();
      stopPointer();
      orderKeys.dispose();
      stopHotkeys();
      box.dispose();
    },
  };
}
