import { boxSelect, type ScreenPoint } from "../render/picking";
import { DISMISS_KEY } from "./bindings";
import { bindCanvasPointer, type PixelPoint, type PointerHandlers } from "./canvasPointer";
import {
  contextOrder,
  resolveSelection,
  type ClickTarget,
  type SelectedUnit,
  type UnitCommand,
} from "./commands";
import type { Dispose } from "./dom";
import { bindHotkeys } from "./hotkeys";
import { bindOrderKeys, type OrderKeyPorts } from "./orderKeys";
import { routePlacement, type PlacementPorts } from "./placementInput";
import { applyPick } from "./selection";
import { createSelectionBox } from "./selectionBox";
import { SelectionStore } from "./selectionStore";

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
  readonly selection?: SelectionStore;
  readonly onOrder?: (command: UnitCommand) => void;
}

export interface BattleInput {
  selection(): readonly number[];
  dispose: Dispose;
}

function cancelPlacement({ placement, overlayOpen }: BattleInputPorts): void {
  if (overlayOpen?.() === true) return;
  if (placement?.active() === true) placement.cancel();
}

function orderKeyPorts(
  ports: BattleInputPorts,
  liveSelection: () => SelectedUnit[],
  send: (command: UnitCommand | undefined) => void,
): OrderKeyPorts {
  return {
    canvas: ports.canvas,
    player: ports.player,
    liveSelection,
    targetAt: (point) => ports.targetAt(point),
    send,
    placementActive: () => ports.placement?.active() === true,
    overlayOpen: () => ports.overlayOpen?.() === true,
  };
}

export function bindBattleInput(ports: BattleInputPorts): BattleInput {
  const store = ports.selection ?? new SelectionStore();
  const box = createSelectionBox(ports.host, ports.canvas);
  const liveSelection = (): SelectedUnit[] => {
    const alive = resolveSelection(store.current, (id) => ports.lookup(id));
    store.set(alive.map((unit) => unit.id));
    return alive;
  };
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
    order: (point) => {
      const target = ports.targetAt(point);
      if (target) send(contextOrder(liveSelection(), target, ports.player));
    },
  };
  const orderKeys = bindOrderKeys(orderKeyPorts(ports, liveSelection, send));
  const stopPointer = bindCanvasPointer(
    ports.canvas,
    orderKeys.route(ports.placement ? routePlacement(pointer, ports.placement) : pointer),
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
  return {
    selection: () => store.current,
    dispose() {
      stopPointer();
      orderKeys.dispose();
      stopHotkeys();
      box.dispose();
    },
  };
}
