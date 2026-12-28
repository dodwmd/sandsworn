import { boxSelect, type ScreenPoint } from "../render/picking";
import { STOP_KEY } from "./bindings";
import { bindCanvasPointer, type PixelPoint } from "./canvasPointer";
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
import { applyPick } from "./selection";
import { createSelectionBox } from "./selectionBox";

export interface BattleInputPorts {
  readonly player: number;
  readonly canvas: HTMLElement;
  readonly host: HTMLElement;
  unitPoints(): readonly ScreenPoint[];
  lookup(id: number): SelectedUnit | undefined;
  targetAt(point: PixelPoint): ClickTarget | null;
  submit(commands: readonly UnitCommand[]): void;
}

export interface BattleInput {
  selection(): readonly number[];
  dispose: Dispose;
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
  const stopPointer = bindCanvasPointer(ports.canvas, {
    preview: (rect) => {
      if (rect) box.show(rect);
      else box.hide();
    },
    select: (rect, modifiers) => {
      const picked = boxSelect(ports.unitPoints(), rect, { owner: ports.player });
      selected = applyPick(selected, picked, modifiers);
    },
    order: (point) => {
      const target = ports.targetAt(point);
      if (target) send(contextOrder(liveSelection(), target, ports.player));
    },
  });
  const stopHotkeys = bindHotkeys(
    window,
    new Map([
      [
        STOP_KEY,
        () => {
          send(stopOrder(liveSelection(), ports.player));
        },
      ],
    ]),
  );
  return {
    selection: () => selected,
    dispose() {
      stopPointer();
      stopHotkeys();
      box.dispose();
    },
  };
}
