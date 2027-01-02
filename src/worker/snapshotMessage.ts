import type { DisturbanceColumns, SnapshotMessage } from "../game/protocol";
import { detectedDisturbance } from "../sim/disturbanceView";
import { SnapshotMemory } from "./snapshotMemory";
import { buildHud } from "./hudRecord";
import { eventsForPlayer, type PlayerEvent } from "../sim/eventRelevance";
import { ONE } from "../sim/fixed";
import type { PlayerView, Sim } from "../sim/tick";
import type { SimEvent } from "../sim/world";

export interface OutgoingSnapshot {
  readonly message: SnapshotMessage;
  readonly transfer: ArrayBuffer[];
}

function livingRows(alive: Readonly<Uint8Array>, visible: Set<number> | undefined): number[] {
  const rows: number[] = [];
  alive.forEach((flag, row) => {
    if (flag !== 0 && (!visible || visible.has(row))) rows.push(row);
  });
  return rows;
}

function gather<T extends Record<number, number>>(
  target: T,
  source: ArrayLike<number>,
  rows: readonly number[],
  scale = 1,
): T {
  rows.forEach((row, index) => {
    target[index] = source[row] / scale;
  });
  return target;
}

function gatherOwn<T extends Record<number, number>>(
  target: T,
  source: ArrayLike<number>,
  rows: readonly number[],
  ownerAt: (row: number) => boolean,
): T {
  rows.forEach((row, index) => {
    if (ownerAt(row)) target[index] = source[row];
  });
  return target;
}

function eventsFor(
  events: readonly SimEvent[],
  view: PlayerView | undefined,
  visibleIds: ReadonlySet<number> | undefined,
  player: number,
): PlayerEvent[] {
  if (!view || !visibleIds) return [...events];
  return eventsForPlayer(events, {
    player,
    tileVisible: view.tileVisible,
    entityVisible: (id) => visibleIds.has(id),
  });
}

export interface StepDelta {
  readonly events: PlayerEvent[];
  readonly glint: Int32Array<ArrayBuffer>;
  readonly slabs: Int32Array<ArrayBuffer>;
}

export function stepDelta(
  sim: Sim,
  events: readonly SimEvent[],
  player: number,
  memory: SnapshotMemory,
): StepDelta {
  const view = sim.view(player);
  const visibleIds = view && new Set(view.entityIds);
  const vis = view?.vis ?? new Uint8Array(0);
  const glint = memory.glint.changes(sim.world.grid, vis);
  const slabs = memory.slabs.newlySeen(sim.world.grid, vis);
  return { events: eventsFor(events, view, visibleIds, player), glint, slabs };
}

function joinColumn(
  deltas: readonly StepDelta[],
  column: "glint" | "slabs",
): Int32Array<ArrayBuffer> {
  return Int32Array.from(deltas.flatMap((delta) => Array.from(delta[column])));
}

export function joinDeltas(deltas: readonly StepDelta[]): StepDelta {
  return {
    events: deltas.flatMap((delta) => delta.events),
    glint: joinColumn(deltas, "glint"),
    slabs: joinColumn(deltas, "slabs"),
  };
}

export function buildSnapshot(
  sim: Sim,
  events: readonly SimEvent[],
  player: number,
  memory = new SnapshotMemory(),
): OutgoingSnapshot {
  return snapshotWith(sim, player, stepDelta(sim, events, player, memory));
}

function disturbanceColumns(
  sim: Sim,
  player: number,
  view: PlayerView | undefined,
): DisturbanceColumns {
  const cells = detectedDisturbance(sim.world, player, view?.tileVisible);
  return {
    x: Uint16Array.from(cells, (cell) => cell.x),
    y: Uint16Array.from(cells, (cell) => cell.y),
    remaining: Uint16Array.from(cells, (cell) => cell.remaining),
  };
}

export function snapshotWith(sim: Sim, player: number, delta: StepDelta): OutgoingSnapshot {
  const snap = sim.snapshot();
  const { store } = sim.world;
  const isOwn = (row: number): boolean => snap.owner[row] === player;
  const view = sim.view(player);
  const visibleIds = view && new Set(view.entityIds);
  const rows = livingRows(snap.alive, visibleIds);
  const count = rows.length;
  const entities = {
    id: Uint32Array.from(rows),
    x: gather(new Float32Array(count), snap.x, rows, ONE),
    y: gather(new Float32Array(count), snap.y, rows, ONE),
    hp: gather(new Int32Array(count), snap.hp, rows),
    owner: gather(new Uint8Array(count), snap.owner, rows),
    def: gather(new Uint16Array(count), snap.def, rows),
    kind: gather(new Uint8Array(count), snap.kind, rows),
    order: gatherOwn(new Uint8Array(count), store.order, rows, isOwn),
    state: gatherOwn(new Uint8Array(count), store.state, rows, isOwn),
    cargo: gatherOwn(new Int32Array(count), store.cargo, rows, isOwn),
    carriedBy: gatherOwn(new Int32Array(count).fill(-1), store.carriedBy, rows, isOwn),
  };
  const vis = view?.vis ?? new Uint8Array(0);
  const { glint, slabs } = delta;
  const disturbance = disturbanceColumns(sim, player, view);
  const columns = [
    ...Object.values(entities),
    vis,
    glint,
    slabs,
    disturbance.x,
    disturbance.y,
    disturbance.remaining,
  ];
  return {
    message: {
      type: "snapshot",
      tick: snap.tick,
      entities,
      events: delta.events,
      vis,
      glint,
      slabs,
      disturbance,
      hud: buildHud(sim.world, player, visibleIds),
    },
    transfer: columns.map((column) => column.buffer),
  };
}
