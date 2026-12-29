import { HarvestState } from "../sim/harvestState";
import { Order } from "../sim/orderState";

const ORDER_LABELS = new Map<number, string>([
  [Order.Move, "Moving"],
  [Order.Attack, "Attacking"],
  [Order.AttackMove, "Attack-moving"],
  [Order.Hold, "Holding position"],
  [Order.Pickup, "Picking up"],
  [Order.Drop, "Dropping off"],
]);

const HARVEST_LABELS = new Map<number, string>([
  [HarvestState.ToGlint, "Heading to glint"],
  [HarvestState.LiftedToGlint, "Heading to glint"],
  [HarvestState.Mining, "Mining glint"],
  [HarvestState.ToRefinery, "Returning to refinery"],
  [HarvestState.LiftedToRefinery, "Returning to refinery"],
  [HarvestState.Unloading, "Unloading"],
  [HarvestState.Waiting, "Waiting for the refinery"],
  [HarvestState.WaitingForCell, "Waiting for the refinery"],
]);

export function orderLabel(order: number, harvestState: number, harvests: boolean): string {
  const ordered = ORDER_LABELS.get(order);
  if (ordered) return ordered;
  return (harvests ? HARVEST_LABELS.get(harvestState) : undefined) ?? "Idle";
}
