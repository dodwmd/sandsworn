import {
  CommandQueue,
  type Command,
  type LoggedCommand,
  type QueuedCommand,
  type RejectReason,
} from "./commands";
import type { Fog } from "./fog";
import { visibleEntityIds, type FootprintOf } from "./fogSnapshot";
import { sanitizeCommand } from "./sanitize";
import { validateCommand } from "./validation";
import { drainEvents, type SimEvent, type World } from "./world";

export type System = (world: World) => void;

export interface FogLayer {
  readonly fog: Fog;
  readonly update: System;
  readonly footprintOf: FootprintOf;
}
export type CommandHandler = (
  world: World,
  player: number,
  command: Command,
) => RejectReason | null;

export const GUARD_ORDER = ["courier", "queue"] as const;
export type GuardName = (typeof GUARD_ORDER)[number];

export interface Snapshot {
  readonly tick: number;
  readonly alive: Readonly<Uint8Array>;
  readonly def: Readonly<Int32Array>;
  readonly kind: Readonly<Uint8Array>;
  readonly owner: Readonly<Int8Array>;
  readonly x: Readonly<Int32Array>;
  readonly y: Readonly<Int32Array>;
  readonly hp: Readonly<Int32Array>;
}

export interface PlayerView {
  readonly vis: Uint8Array<ArrayBuffer>;
  readonly entityIds: Int32Array;
  readonly tileVisible: (x: number, y: number) => boolean;
}

export class Sim {
  readonly systems: System[] = [];
  readonly handlers: CommandHandler[] = [];
  private readonly guards = new Map<GuardName, CommandHandler>();
  private readonly queue = new CommandQueue();
  private readonly applied: LoggedCommand[] = [];
  private readonly appliedGenerated: LoggedCommand[] = [];
  private fogLayer: FogLayer | undefined;

  constructor(readonly world: World) {}

  setGuard(name: GuardName, guard: CommandHandler): void {
    this.guards.set(name, guard);
  }

  get fog(): Fog | undefined {
    return this.fogLayer?.fog;
  }

  get log(): LoggedCommand[] {
    return structuredClone(this.applied);
  }

  get generatedLog(): LoggedCommand[] {
    return structuredClone(this.appliedGenerated);
  }

  attachFog(layer: FogLayer): void {
    this.fogLayer = layer;
    layer.update(this.world);
  }

  view(player: number): PlayerView | undefined {
    const layer = this.fogLayer;
    if (!layer) return undefined;
    const { fog, footprintOf } = layer;
    return {
      vis: fog.snapshotGrid(player),
      entityIds: visibleEntityIds(this.world, fog, player, footprintOf),
      tileVisible: (x, y) => fog.isVisible(player, x, y),
    };
  }

  submit(command: unknown, player: number): void {
    this.enqueue(command, player, false);
  }

  submitGenerated(command: unknown, player: number): void {
    this.enqueue(command, player, true);
  }

  step(): SimEvent[] {
    this.applyQueuedCommands();
    for (const system of this.systems) system(this.world);
    this.fogLayer?.update(this.world);
    this.world.tick++;
    return drainEvents(this.world);
  }

  snapshot(): Snapshot {
    const { store, tick } = this.world;
    const end = store.highWater;
    return {
      tick,
      alive: store.aliveFlags.slice(0, end),
      def: store.def.slice(0, end),
      kind: store.kind.slice(0, end),
      owner: store.owner.slice(0, end),
      x: store.x.slice(0, end),
      y: store.y.slice(0, end),
      hp: store.hp.slice(0, end),
    };
  }

  private enqueue(command: unknown, player: number, generated: boolean): void {
    const origin = generated ? { generated: true as const } : {};
    try {
      this.queue.push({ player, command: sanitizeCommand(command), ...origin });
    } catch {
      this.queue.push({ player, command: null, rejection: "malformedCommand", ...origin });
    }
  }

  private applyQueuedCommands(): void {
    for (const queued of this.queue.drain()) this.applyOne(queued);
  }

  private applyOne({ player, command, rejection, generated }: QueuedCommand): void {
    const verdict = rejection
      ? { reason: rejection }
      : validateCommand(this.world, command, player);
    if ("reason" in verdict) {
      this.reject(verdict.reason, player);
      return;
    }
    const reason = this.handle(verdict.command, player);
    if (reason) this.reject(reason, player);
    else {
      const log = generated ? this.appliedGenerated : this.applied;
      log.push({ tick: this.world.tick, player, command: verdict.command });
    }
  }

  private reject(reason: RejectReason, player: number): void {
    this.world.events.push({ type: "commandRejected", reason, player });
  }

  private handle(command: Command, player: number): RejectReason | null {
    const guards = GUARD_ORDER.flatMap((name) => this.guards.get(name) ?? []);
    for (const handler of [...guards, ...this.handlers]) {
      const reason = handler(this.world, player, command);
      if (reason) return reason;
    }
    return null;
  }
}
