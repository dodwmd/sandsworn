import { boxSelect, type ScreenPoint } from "../render/picking";
import { DISMISS_KEY, STOP_KEY } from "./bindings";
import { bindCanvasPointer, type PixelPoint, type PointerHandlers } from "./canvasPointer";
import {
  contextOrder,
  resolveSelection,
  stopOrder,
  type ClickTarget,
  type SelectedUnit,
  type UnitCommand,
} from "./commands";
import type { Dispose } from "./dom";
import { bindHotkeys } from "./hotkeys";
import { routePlacement, type PlacementPorts } from "./placementInput";
import { applyPick, type PickModifiers } from "./selection";
import { bindSelectionAids, type BoundAids, type SelectionAids } from "./selectionAids";
import { createSelectionBox } from "./selectionBox";
import { SelectionStore } from "./selectionStore";
import { withStructureSelection } from "./structurePick";
import { stillThere, type UnitChanges } from "./unitChanges";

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
  readonly aids?: SelectionAids;
  readonly selection?: SelectionStore;
  readonly onOrder?: (command: UnitCommand) => void;
  readonly ownStructureAt?: (point: PixelPoint) => number | undefined;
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

function pruneToLiveUnits(store: SelectionStore, ports: BattleInputPorts): SelectedUnit[] {
  const alive = resolveSelection(store.current, (id) => ports.lookup(id));
  if (!store.isStructure) store.set(alive.map((unit) => unit.id));
  return alive;
}

function withOwnStructures(
  pointer: PointerHandlers,
  store: SelectionStore,
  ports: BattleInputPorts,
): PointerHandlers {
  const { ownStructureAt } = ports;
  if (!ownStructureAt) return pointer;
  const unitPoints = (): readonly ScreenPoint[] => ports.unitPoints();
  return withStructureSelection(pointer, store, {
    player: ports.player,
    unitPoints,
    ownStructureAt,
  });
}

function bindAids(ports: BattleInputPorts, store: SelectionStore): BoundAids | undefined {
  return (
    ports.aids &&
    bindSelectionAids(
      ports.aids,
      {
        current: () => (store.isStructure ? [] : store.current),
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

function sameTypePick(
  ports: BattleInputPorts,
  point: PixelPoint,
  current: readonly number[],
  modifiers: PickModifiers,
): number[] {
  const target = ports.targetAt(point);
  if (target?.kind !== "entity" || target.owner !== ports.player) return [...current];
  return applyPick(current, ports.aids?.sameType(target.id) ?? [], modifiers);
}

function bindOrderKeys(ports: BattleInputPorts, stop: () => void): Dispose {
  return bindHotkeys(
    window,
    new Map([
      [STOP_KEY, stop],
      [
        DISMISS_KEY,
        () => {
          cancelPlacement(ports);
        },
      ],
    ]),
  );
}

export function bindBattleInput(ports: BattleInputPorts): BattleInput {
  const store = ports.selection ?? new SelectionStore();
  const box = createSelectionBox(ports.host, ports.canvas);
  const liveSelection = (): SelectedUnit[] => pruneToLiveUnits(store, ports);
  const send = (command: UnitCommand | undefined): void => {
    if (!command) return;
    ports.submit([command]);
    ports.onOrder?.(command);
  };
  const pointer: PointerHandlers = {
    preview: (rect) => {
      if (rect) box.show(rect);
      else box.hide();
    },
    select: (rect, modifiers) => {
      const picked = boxSelect(ports.unitPoints(), rect, { owner: ports.player });
      store.set(applyPick(store.current, picked, modifiers));
    },
    doubleClick: (point, modifiers) => {
      store.set(sameTypePick(ports, point, store.current, modifiers));
    },
    order: (point) => {
      const target = ports.targetAt(point);
      if (target) send(contextOrder(liveSelection(), target, ports.player));
    },
  };
  const picking = withOwnStructures(pointer, store, ports);
  const stopPointer = bindCanvasPointer(
    ports.canvas,
    ports.placement ? routePlacement(picking, ports.placement) : picking,
  );
  const stopHotkeys = bindOrderKeys(ports, () => {
    send(stopOrder(liveSelection(), ports.player));
  });
  const stopAids = bindAids(ports, store);
  return {
    selection: () => store.current,
    observe: (changes) => {
      store.retain((ids) => stillThere(ids, changes));
      stopAids?.observe(changes);
    },
    dispose() {
      stopAids?.dispose();
      stopPointer();
      stopHotkeys();
      box.dispose();
    },
  };
}
