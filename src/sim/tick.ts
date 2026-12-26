import { CommandQueue, type Command, type LoggedCommand } from "./commands";
import { createMovementSystem } from "./movement";
import { applyOrder } from "./orders";
import { sanitizeCommand } from "./sanitize";
import { validateCommand } from "./validation";
import { drainEvents, type SimEvent, type World } from "./world";

export type System = (world: World) => void;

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

export class Sim {
  readonly systems: System[] = [];
  private readonly queue = new CommandQueue();
  private readonly applied: LoggedCommand[] = [];

  constructor(
    readonly world: World,
    unitSpeeds?: Int32Array,
  ) {
    if (unitSpeeds) this.systems.push(createMovementSystem(unitSpeeds));
  }

  get log(): LoggedCommand[] {
    return structuredClone(this.applied);
  }

  submit(command: Command, player: number): void {
    try {
      this.queue.push({ player, command: sanitizeCommand(command) });
    } catch {
      this.queue.push({ player, command: null, rejection: "malformedCommand" });
    }
  }

  step(): SimEvent[] {
    this.applyQueuedCommands();
    for (const system of this.systems) system(this.world);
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

  private applyQueuedCommands(): void {
    for (const { player, command, rejection } of this.queue.drain()) {
      const verdict = rejection
        ? { reason: rejection }
        : validateCommand(this.world, command, player);
      if ("reason" in verdict) {
        this.world.events.push({ type: "commandRejected", reason: verdict.reason, player });
      } else {
        this.applied.push({ tick: this.world.tick, player, command: verdict.command });
        applyOrder(this.world, verdict.command);
      }
    }
  }
}
