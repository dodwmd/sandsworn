import { TICKS_PER_SECOND } from "../shared/tickRate";
import type { RejectReason } from "../sim/commands";
import type { SnapshotMessage } from "./protocol";

export const NOTICE_TICKS = 3 * TICKS_PER_SECOND;

const REASON_TEXT: Readonly<Record<RejectReason, string>> = {
  unknownUnit: "That unit is gone",
  wrongOwner: "That is not yours",
  invalidTarget: "Invalid target",
  invalidTile: "Invalid tile",
  blocksRefineryDock: "Leave the refinery a way out for harvesters",
  notRock: "Slabs need bare rock",
  alreadySlab: "Already concrete",
  notAdjacent: "Slabs must touch existing concrete",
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
  tooManyCommands: "Too many commands",
};

export function rejectText(reason: RejectReason): string {
  return REASON_TEXT[reason];
}

export interface RejectNotice {
  observe(snapshot: SnapshotMessage): string;
}

function isReason(value: unknown): value is RejectReason {
  return typeof value === "string" && Object.hasOwn(REASON_TEXT, value);
}

function rejectionFor(snapshot: SnapshotMessage, player: number): string | undefined {
  let latest: string | undefined;
  for (const event of snapshot.events) {
    if (event.type === "commandRejected" && event.player === player && isReason(event.reason)) {
      latest = REASON_TEXT[event.reason];
    }
  }
  return latest;
}

export function createRejectNotice(player: number): RejectNotice {
  let text = "";
  let shownAt = 0;
  return {
    observe(snapshot) {
      const rejection = rejectionFor(snapshot, player);
      if (rejection !== undefined) {
        text = rejection;
        shownAt = snapshot.tick;
      } else if (snapshot.tick - shownAt >= NOTICE_TICKS) {
        text = "";
      }
      return text;
    },
  };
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
