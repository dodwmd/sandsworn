import type { PixelPoint, PointerHandlers } from "./canvasPointer";
import {
  contextOrder,
  liftDropOrder,
  moveOrder,
  soleLifter,
  type ClickTarget,
  type SelectedUnit,
  type UnitCommand,
} from "./commands";

export const NOT_CARRIABLE_NOTICE = "Lifters only carry your own vehicles";
export const DROP_ON_GROUND_NOTICE = "Set the vehicle down on free ground";

export interface LiftContext {
  readonly player: number;
  readonly meta: boolean;
  carrying(lifterId: number): boolean;
}

export interface LiftPorts {
  carrying(lifterId: number): boolean;
  notice(text: string): void;
}

export interface LiftOrderPorts extends LiftPorts {
  readonly player: number;
  liveSelection(): SelectedUnit[];
  targetAt(point: PixelPoint): ClickTarget | null;
  send(command: UnitCommand | undefined): void;
}

export type LiftOrder = { readonly command: UnitCommand } | { readonly refusal: string };

function entityOrder(
  selection: readonly SelectedUnit[],
  lifter: SelectedUnit,
  target: ClickTarget,
  context: LiftContext,
): LiftOrder {
  const order = contextOrder(selection, target, context.player);
  if (order?.type === "liftPickup") return { command: order };
  return { refusal: context.carrying(lifter.id) ? DROP_ON_GROUND_NOTICE : NOT_CARRIABLE_NOTICE };
}

function groundOrder(
  selection: readonly SelectedUnit[],
  lifter: SelectedUnit,
  target: ClickTarget,
  context: LiftContext,
): LiftOrder | undefined {
  const drop = context.carrying(lifter.id)
    ? liftDropOrder(selection, target, context.player)
    : undefined;
  return drop && { command: drop };
}

export function liftOrderFor(
  selection: readonly SelectedUnit[],
  target: ClickTarget,
  context: LiftContext,
): LiftOrder | undefined {
  const lifter = soleLifter(selection, context.player);
  if (!lifter) return undefined;
  if (context.meta) {
    const move = moveOrder(selection, target, context.player);
    return move && { command: move };
  }
  if (target.kind === "entity") return entityOrder(selection, lifter, target, context);
  return groundOrder(selection, lifter, target, context);
}

export function withLiftOrders(handlers: PointerHandlers, ports: LiftOrderPorts): PointerHandlers {
  return {
    ...handlers,
    order(point, modifiers) {
      const target = ports.targetAt(point);
      const order =
        target &&
        liftOrderFor(ports.liveSelection(), target, {
          player: ports.player,
          meta: modifiers?.meta === true,
          carrying: (id) => ports.carrying(id),
        });
      if (!order) handlers.order(point, modifiers);
      else if ("command" in order) ports.send(order.command);
      else ports.notice(order.refusal);
    },
  };
}
