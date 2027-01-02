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
  ports: LiftOrderPorts,
  selection: readonly SelectedUnit[],
  lifter: SelectedUnit,
  target: ClickTarget,
): Decision {
  const order = contextOrder(selection, target, ports.player);
  if (order?.type === "liftPickup") return { command: order };
  const refusal = ports.carrying(lifter.id) ? DROP_ON_GROUND_NOTICE : NOT_CARRIABLE_NOTICE;
  return { refusal };
}

function decide(
  ports: LiftOrderPorts,
  selection: readonly SelectedUnit[],
  lifter: SelectedUnit,
  target: ClickTarget,
): Decision | undefined {
  if (target.kind === "entity") return pickupOrRefuse(ports, selection, lifter, target);
  const drop = ports.carrying(lifter.id)
    ? liftDropOrder(selection, target, ports.player)
    : undefined;
  return drop && { command: drop };
}

function apply(ports: LiftOrderPorts, decision: Decision): void {
  if ("command" in decision) ports.send(decision.command);
  else ports.notice(decision.refusal);
}

function plainMove(ports: LiftOrderPorts, point: PixelPoint): boolean {
  const target = ports.targetAt(point);
  const move = target && moveOrder(ports.liveSelection(), target, ports.player);
  if (move) ports.send(move);
  return move !== undefined;
}

function liftDecision(ports: LiftOrderPorts, point: PixelPoint): Decision | undefined {
  const selection = ports.liveSelection();
  const lifter = soleLifter(selection, ports.player);
  const target = lifter && ports.targetAt(point);
  return lifter && target ? decide(ports, selection, lifter, target) : undefined;
}

export function withLiftOrders(handlers: PointerHandlers, ports: LiftOrderPorts): PointerHandlers {
  return {
    ...handlers,
    order(point, modifiers) {
      if (modifiers?.meta === true && plainMove(ports, point)) return;
      const decision = modifiers?.meta === true ? undefined : liftDecision(ports, point);
      if (decision) apply(ports, decision);
      else handlers.order(point, modifiers);
    },
  };
}
