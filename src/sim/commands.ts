export type Command =
  | { type: "move"; unitIds: number[]; x: number; y: number }
  | { type: "attack"; unitIds: number[]; targetId: number }
  | { type: "attackMove"; unitIds: number[]; x: number; y: number }
  | { type: "holdPosition"; unitIds: number[] }
  | { type: "stop"; unitIds: number[] }
  | { type: "harvest"; unitIds: number[]; x: number; y: number }
  | { type: "queueStructure"; player: number; structureId: number }
  | { type: "placeStructure"; player: number; structureId: number; x: number; y: number }
  | { type: "placeSlab"; player: number; x: number; y: number }
  | { type: "queueUnit"; player: number; producerId: number; unitId: number }
  | { type: "cancelQueue"; player: number; itemId: number }
  | { type: "liftPickup"; lifterId: number; targetId: number }
  | { type: "liftDrop"; lifterId: number; x: number; y: number }
  | { type: "setRally"; producerId: number; x: number; y: number }
  | { type: "sell"; structureId: number };

export type RejectReason =
  | "unknownUnit"
  | "wrongOwner"
  | "invalidTarget"
  | "invalidTile"
  | "unknownCommand"
  | "malformedCommand";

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
