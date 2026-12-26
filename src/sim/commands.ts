import type { Command } from "./command-schema";

export type { Command };

export type RejectReason =
  | "unknownUnit"
  | "wrongOwner"
  | "invalidTarget"
  | "invalidTile"
  | "unknownCommand"
  | "malformedCommand"
  | "unknownDefinition"
  | "notAllowed"
  | "requirementsUnmet"
  | "notEnoughSupplies"
  | "queueFull"
  | "notProducer"
  | "notReady"
  | "unknownItem";

export interface QueuedCommand {
  player: number;
  command: unknown;
  rejection?: RejectReason;
}

export interface LoggedCommand {
  tick: number;
  player: number;
  command: Command;
}

export class CommandQueue {
  private pending: QueuedCommand[] = [];

  push(entry: QueuedCommand): void {
    this.pending.push(entry);
  }

  drain(): QueuedCommand[] {
    const drained = this.pending;
    this.pending = [];
    return drained;
  }
}
