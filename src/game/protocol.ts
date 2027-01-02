import type { QueuedLegView } from "../sim/orderQueueView";

export interface GameCommand {
  readonly type: string;
  readonly [field: string]: unknown;
}

interface GameEvent {
  readonly type: string;
  readonly [field: string]: unknown;
}

export interface InitMessage {
  readonly type: "init";
  readonly level: string;
  readonly factions: readonly string[];
  readonly seed: number;
}

interface CommandsMessage {
  readonly type: "commands";
  readonly cmds: readonly GameCommand[];
}

const NEUTRAL_WIRE_OWNER = 255;

export function ownerFromWire(owner: number): number {
  return owner === NEUTRAL_WIRE_OWNER ? -1 : owner;
}

interface EntityColumns {
  readonly id: Uint32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly hp: Int32Array;
  readonly owner: Uint8Array;
  readonly def: Uint16Array;
  readonly kind: Uint8Array;
  readonly order: Uint8Array;
  readonly state: Uint8Array;
  readonly cargo: Int32Array;
  readonly carriedBy: Int32Array;
}

export interface DisturbanceColumns {
  readonly x: Uint16Array<ArrayBuffer>;
  readonly y: Uint16Array<ArrayBuffer>;
  readonly remaining: Uint16Array<ArrayBuffer>;
}

export interface HudQueueEntry {
  readonly id: number;
  readonly producer: number;
  readonly kind: "unit" | "structure";
  readonly def: number;
  readonly progress: number;
  readonly ready: boolean;
}

export interface HudRally {
  readonly producer: number;
  readonly x: number;
  readonly y: number;
}

export interface HudRepair {
  readonly structure: number;
  readonly paused: boolean;
}

export type HudLeg = QueuedLegView;

export interface HudRecord {
  readonly supplies: number;
  readonly committed: number;
  readonly powerProduced: number;
  readonly powerUsed: number;
  readonly queue: readonly HudQueueEntry[];
  readonly rallies: readonly HudRally[];
  readonly repairs: readonly HudRepair[];
  readonly queuedLegs: readonly HudLeg[];
}

export interface SnapshotMessage {
  readonly type: "snapshot";
  readonly tick: number;
  readonly entities: EntityColumns;
  readonly events: readonly GameEvent[];
  readonly vis: Uint8Array;
  readonly glint: Int32Array;
  readonly disturbance: DisturbanceColumns;
  readonly slabs: Int32Array;
  readonly hud: HudRecord;
}

interface ErrorMessage {
  readonly type: "error";
  readonly message: string;
}

export type ControlMessage =
  | { readonly type: "control"; readonly action: "pause" | "resume" }
  | { readonly type: "control"; readonly action: "speed"; readonly value: number };

export type ClientMessage = InitMessage | CommandsMessage | ControlMessage;
export type ServerMessage = SnapshotMessage | ErrorMessage;
