import { Sim } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";
import type { InitMessage, ServerMessage, SnapshotMessage } from "../../../src/game/protocol";
import type { Schedule } from "../../../src/worker/attach";
import type { HostPort } from "../../../src/worker/host";

export const ANY_UNIT_DEF = 3;
export const ANY_STRUCTURE_DEF = 4;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 100, powerProduced: 0, powerUsed: 0, isAI: true },
];

export const initMessage: InitMessage = {
  type: "init",
  level: "test",
  factions: ["a", "b"],
  seed: 7,
};

export function makeTestSim(init: InitMessage): Sim {
  const sim = new Sim(createWorld({ width: 8, height: 8, seed: init.seed, players }));
  spawnEntity(sim.world, { def: ANY_UNIT_DEF, kind: 1, owner: 0, x: 1 << 16, y: 3 << 16, hp: 90 });
  spawnEntity(sim.world, {
    def: ANY_STRUCTURE_DEF,
    kind: 2,
    owner: 1,
    x: 5 << 16,
    y: 2 << 16,
    hp: 40,
  });
  return sim;
}

interface Posted {
  readonly message: ServerMessage;
  readonly transfer: readonly Transferable[];
}

export interface RecordingPort extends HostPort {
  readonly posted: Posted[];
  snapshots(): SnapshotMessage[];
}

export function recordingPort(): RecordingPort {
  const posted: Posted[] = [];
  return {
    posted,
    postMessage(message, transfer): void {
      posted.push({ message, transfer });
    },
    snapshots: () =>
      posted.flatMap(({ message }) => (message.type === "snapshot" ? [message] : [])),
  };
}

export function fakeClock(start = 0): { now: () => number; advance: (ms: number) => void } {
  let time = start;
  return {
    now: () => time,
    advance: (ms) => {
      time += ms;
    },
  };
}

export interface FakeScheduler {
  readonly schedule: Schedule;
  readonly intervals: number[];
  cancelled: number;
  fire(): void;
}

export function fakeScheduler(): FakeScheduler {
  let callback: (() => void) | undefined;
  const scheduler: FakeScheduler = {
    intervals: [],
    cancelled: 0,
    schedule: (next, intervalMs) => {
      callback = next;
      scheduler.intervals.push(intervalMs);
      return () => {
        scheduler.cancelled++;
        callback = undefined;
      };
    },
    fire: () => callback?.(),
  };
  return scheduler;
}

export type Column = Float32Array | Int32Array | Uint8Array | Uint16Array | Uint32Array;

export function columnsOf(snapshot: SnapshotMessage): Column[] {
  const { id, x, y, hp, owner, def, kind, order, state, cargo, carriedBy } = snapshot.entities;
  return [
    id,
    x,
    y,
    hp,
    owner,
    def,
    kind,
    order,
    state,
    cargo,
    carriedBy,
    snapshot.vis,
    snapshot.glint,
    snapshot.slabs,
    snapshot.disturbance.x,
    snapshot.disturbance.y,
    snapshot.disturbance.remaining,
  ];
}
