import type { Command } from "./command-schema";

export type { Command };

export type RejectReason =
  | "unknownUnit"
  | "wrongOwner"
  | "invalidTarget"
  | "invalidTile"
  | "blocksRefineryDock"
  | "notRock"
  | "alreadySlab"
  | "notAdjacent"
  | "notSeen"
  | "unknownCommand"
  | "malformedCommand"
  | "unknownDefinition"
  | "notAllowed"
  | "requirementsUnmet"
  | "notEnoughSupplies"
  | "queueFull"
  | "notProducer"
  | "notReady"
  | "unknownItem"
  | "overCapacity"
  | "notCarrying"
  | "courierDuty"
  | "notHarvester"
  | "noRefinery"
  | "lastStructure"
  | "fullHealth"
  | "orderQueueFull"
  | "cannotQueue"
  | "tooManyCommands";

export interface QueuedCommand {
  player: number;
  command: unknown;
  rejection?: RejectReason;
  generated?: true;
}

export interface LoggedCommand {
  tick: number;
  player: number;
  command: Command;
}

export const MAX_QUEUED_COMMANDS = 1024;

export class CommandQueue {
  private pending: QueuedCommand[] = [];
  private readonly overflowed = new Set<number>();

  push(entry: QueuedCommand): void {
    if (this.pending.length < MAX_QUEUED_COMMANDS) this.pending.push(entry);
    else this.overflowed.add(entry.player);
  }

  drain(): QueuedCommand[] {
    const drained = this.pending;
    for (const player of this.overflowed) {
      drained.push({ player, command: null, rejection: "tooManyCommands" });
    }
    this.pending = [];
    this.overflowed.clear();
    return drained;
  }
}
