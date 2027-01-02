import { isDragBox } from "../render/picking";
import { ATTACK_MOVE_KEY, DISMISS_KEY, HOLD_KEY, STOP_KEY } from "./bindings";
import type { PixelPoint, PointerHandlers } from "./canvasPointer";
import {
  attackMoveOrder,
  HARVESTERS_SKIPPED_NOTICE,
  holdOrder,
  skippedHarvesters,
  stopOrder,
} from "./commands";
import type { ClickTarget, SelectedUnit, UnitCommand } from "./commands";
import type { Dispose } from "./dom";
import { bindHotkeys } from "./hotkeys";

const ARMED_CURSOR = "crosshair";

export interface OrderKeyPorts {
  readonly cursor: { set(cursor: string): void };
  readonly player: number;
  liveSelection(): SelectedUnit[];
  targetAt(point: PixelPoint): ClickTarget | null;
  send(command: UnitCommand | undefined): void;
  readonly notice?: (text: string) => void;
  placementActive(): boolean;
  onPlacementStart(listener: () => void): Dispose;
  overlayOpen(): boolean;
}

export interface OrderKeys {
  route(handlers: PointerHandlers): PointerHandlers;
  dispose: Dispose;
}

interface AttackMoveMode {
  isArmed(): boolean;
  arm(): void;
  cancel(): void;
  commitAt(point: PixelPoint, queued: boolean): void;
}

function createAttackMoveMode(ports: OrderKeyPorts): AttackMoveMode {
  let armed = false;
  const set = (value: boolean): void => {
    armed = value;
    ports.cursor.set(value ? ARMED_CURSOR : "");
  };
  return {
    isArmed: () => armed,
    arm() {
      set(!ports.placementActive() && ports.liveSelection().length > 0);
    },
    cancel() {
      set(false);
    },
    commitAt(point, queued) {
      set(false);
      const target = ports.targetAt(point);
      if (!target) return;
      const selection = ports.liveSelection();
      const command = attackMoveOrder(selection, target, ports.player, queued);
      ports.send(command);
      if (skippedHarvesters(selection, command, ports.player)) {
        ports.notice?.(HARVESTERS_SKIPPED_NOTICE);
      }
    },
  };
}

function routeAttackMove(handlers: PointerHandlers, mode: AttackMoveMode): PointerHandlers {
  return {
    ...handlers,
    preview(rect) {
      if (!mode.isArmed()) handlers.preview(rect);
    },
    select(rect, modifiers) {
      if (!mode.isArmed()) handlers.select(rect, modifiers);
      else if (!isDragBox(rect)) mode.commitAt({ sx: rect.x0, sy: rect.y0 }, modifiers.shift);
    },
    order(point, modifiers) {
      if (mode.isArmed()) mode.cancel();
      else handlers.order(point, modifiers);
    },
  };
}

export function bindOrderKeys(ports: OrderKeyPorts): OrderKeys {
  const mode = createAttackMoveMode(ports);
  const stopPlacementWatch = ports.onPlacementStart(() => {
    mode.cancel();
  });
  const send = (make: typeof holdOrder): void => {
    mode.cancel();
    ports.send(make(ports.liveSelection(), ports.player));
  };
  const unlessOverlay = (action: () => void) => (): void => {
    if (!ports.overlayOpen()) action();
  };
  const stopKeys = bindHotkeys(
    window,
    new Map([
      [
        ATTACK_MOVE_KEY,
        unlessOverlay(() => {
          mode.arm();
        }),
      ],
      [
        STOP_KEY,
        unlessOverlay(() => {
          send(stopOrder);
        }),
      ],
      [
        HOLD_KEY,
        unlessOverlay(() => {
          send(holdOrder);
        }),
      ],
      [
        DISMISS_KEY,
        () => {
          mode.cancel();
        },
      ],
    ]),
  );
  return {
    route: (handlers) => routeAttackMove(handlers, mode),
    dispose() {
      stopKeys();
      stopPlacementWatch();
      mode.cancel();
    },
  };
}
