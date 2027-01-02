import type { RejectReason } from "../sim/commands";
import { createHeldNotice, type HeldNotice } from "./heldNotice";
import type { SnapshotMessage } from "./protocol";

const REASON_TEXT: Readonly<Record<RejectReason, string>> = {
  unknownUnit: "That unit is gone",
  wrongOwner: "That is not yours",
  invalidTarget: "Invalid target",
  invalidTile: "Invalid tile",
  blocksRefineryDock: "Leave the refinery a way out for harvesters",
  notRock: "Slabs need bare rock",
  alreadySlab: "Already concrete",
  notAdjacent: "Slabs must touch existing concrete",
  notSeen: "Slabs need ground you can see",
  unknownCommand: "Unknown command",
  malformedCommand: "Malformed command",
  unknownDefinition: "Unknown item",
  notAllowed: "Your faction cannot build that",
  requirementsUnmet: "Requirements not met",
  notEnoughSupplies: "Not enough glint",
  queueFull: "Queue is full",
  notProducer: "That structure cannot build this",
  notReady: "Not ready yet",
  unknownItem: "That queue item is gone",
  overCapacity: "Over capacity",
  notCarrying: "Not carrying anything",
  courierDuty: "That lifter is on a delivery run",
  notHarvester: "Only harvesters can unload",
  noRefinery: "You have no refinery",
  lastStructure: "Keep at least one structure",
  fullHealth: "Already at full health",
  orderQueueFull: "Order queue is full",
  cannotQueue: "Those units cannot queue orders",
  tooManyCommands: "Too many commands",
};

const QUEUE_SKIPPED_TEXT = "Some units skipped: they cannot queue orders";

export function rejectText(reason: RejectReason): string {
  return REASON_TEXT[reason];
}

export type RejectNotice = HeldNotice;

function isReason(value: unknown): value is RejectReason {
  return typeof value === "string" && Object.hasOwn(REASON_TEXT, value);
}

function rejectionFor(snapshot: SnapshotMessage, player: number): string | undefined {
  let latest: string | undefined;
  for (const event of snapshot.events) {
    if (event.type === "commandRejected" && event.player === player && isReason(event.reason)) {
      latest = REASON_TEXT[event.reason];
    }
    if (event.type === "queueSkipped" && event.player === player) latest = QUEUE_SKIPPED_TEXT;
  }
  return latest;
}

export function createRejectNotice(player: number): RejectNotice {
  return createHeldNotice((snapshot) => rejectionFor(snapshot, player));
}

export function wasRejected(
  snapshot: SnapshotMessage,
  player: number,
  reason: RejectReason,
): boolean {
  return snapshot.events.some(
    (event) =>
      event.type === "commandRejected" && event.player === player && event.reason === reason,
  );
}
