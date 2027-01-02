import type { PixelPoint, PointerHandlers } from "./canvasPointer";
import {
  contextOrder,
  liftDropOrder,
  soleLifter,
  type ClickTarget,
  type SelectedUnit,
  type UnitCommand,
} from "./commands";

export const NOT_CARRIABLE_NOTICE = "Lifters only carry your own vehicles";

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

type Decision = { readonly command: UnitCommand } | { readonly refusal: string };

function pickupOrRefuse(
  selection: readonly SelectedUnit[],
  target: ClickTarget,
  player: number,
): Decision {
  const order = contextOrder(selection, target, player);
  return order?.type === "liftPickup" ? { command: order } : { refusal: NOT_CARRIABLE_NOTICE };
}

function decide(
  ports: LiftOrderPorts,
  selection: readonly SelectedUnit[],
  lifter: SelectedUnit,
  target: ClickTarget,
): Decision | undefined {
  if (target.kind === "entity") return pickupOrRefuse(selection, target, ports.player);
  const drop = ports.carrying(lifter.id)
    ? liftDropOrder(selection, target, ports.player)
    : undefined;
  return drop && { command: drop };
}

function apply(ports: LiftOrderPorts, decision: Decision): void {
  if ("command" in decision) ports.send(decision.command);
  else ports.notice(decision.refusal);
}

export function withLiftOrders(handlers: PointerHandlers, ports: LiftOrderPorts): PointerHandlers {
  return {
    ...handlers,
    order(point, modifiers) {
      const selection = ports.liveSelection();
      const lifter = modifiers?.meta === true ? undefined : soleLifter(selection, ports.player);
      const target = lifter && ports.targetAt(point);
      const decision = lifter && target ? decide(ports, selection, lifter, target) : undefined;
      if (decision) apply(ports, decision);
      else handlers.order(point, modifiers);
    },
  };
}
