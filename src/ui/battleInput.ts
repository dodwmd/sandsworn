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
}

export interface BattleInput {
  selection(): readonly number[];
  observe(ownUnitIds: readonly number[]): void;
  dispose: Dispose;
}

function cancelPlacement({ placement, overlayOpen }: BattleInputPorts): void {
  if (overlayOpen?.() === true) return;
  if (placement?.active() === true) placement.cancel();
}

interface SelectionCell {
  get(): number[];
  set(ids: readonly number[]): void;
}

function bindAids(ports: BattleInputPorts, cell: SelectionCell): BoundAids | undefined {
  return (
    ports.aids &&
    bindSelectionAids(
      ports.aids,
      {
        current: () => cell.get(),
        alive: (ids) =>
          resolveSelection(ids, (id) => ports.lookup(id))
            .filter((unit) => unit.owner === ports.player)
            .map((unit) => unit.id),
        replace: (ids) => {
          cell.set(ids);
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
  let selected: number[] = [];
  const box = createSelectionBox(ports.host, ports.canvas);
  const liveSelection = (): SelectedUnit[] => {
    const alive = resolveSelection(selected, (id) => ports.lookup(id));
    selected = alive.map((unit) => unit.id);
    return alive;
  };
  const send = (command: UnitCommand | undefined): void => {
    if (command) ports.submit([command]);
  };
  const pointer: PointerHandlers = {
    preview: (rect) => {
      if (rect) box.show(rect);
      else box.hide();
    },
    select: (rect, modifiers) => {
      const picked = boxSelect(ports.unitPoints(), rect, { owner: ports.player });
      selected = applyPick(selected, picked, modifiers);
    },
    doubleClick: (point, modifiers) => {
      selected = sameTypePick(ports, point, selected, modifiers);
    },
    order: (point) => {
      const target = ports.targetAt(point);
      if (target) send(contextOrder(liveSelection(), target, ports.player));
    },
  };
  const stopPointer = bindCanvasPointer(
    ports.canvas,
    ports.placement ? routePlacement(pointer, ports.placement) : pointer,
  );
  const stopHotkeys = bindOrderKeys(ports, () => {
    send(stopOrder(liveSelection(), ports.player));
  });
  const stopAids = bindAids(ports, {
    get: () => selected,
    set: (ids) => {
      selected = [...ids];
    },
  });
  return {
    selection: () => selected,
    observe: (ids) => stopAids?.retain(ids),
    dispose() {
      stopAids?.dispose();
      stopPointer();
      stopHotkeys();
      box.dispose();
    },
  };
}
