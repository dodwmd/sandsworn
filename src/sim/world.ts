import { createBattleState, noteStructureOwner, type BattleState } from "./battle";
import type { RejectReason } from "./commands";
import { EntityKind } from "./defs";
import { Disturbance } from "./disturbance";
import { EntityStore } from "./entities";
import { tileOf } from "./entityTile";
import { OrderQueues } from "./orderQueue";
import { PathStore } from "./pathStore";
import { createProductionState, type ProductionState } from "./production-state";
import { Rng } from "./rng";
import { Grid, type Terrain } from "./terrain";
import { Vibration } from "./vibration";

export const ENTITY_CAPACITY = 4096;
export const MAX_SUPPLIES = 0x7fffffff;

export type Site = Readonly<Record<"owner" | "x" | "y", number>>;

export type SimEvent =
  | { type: "wyrmWarning"; assetId: number; owner: number; x: number; y: number }
  | ({ type: "unitDevoured"; id: number } & Site)
  | ({ type: "unitDied"; id: number } & Site)
  | { type: "unitStormed"; id: number; owner: number }
  | ({ type: "courierLeft"; id: number } & Site)
  | {
      type: "unitFired";
      id: number;
      owner: number;
      x: number;
      y: number;
      targetX: number;
      targetY: number;
    }
  | { type: "unitLifted"; id: number; lifterId: number }
  | { type: "unitDropped"; id: number; x: number; y: number }
  | { type: "harvesterDelivered"; id: number; x: number; y: number }
  | ({ type: "assetAttacked"; id: number; structure: boolean } & Site)
  | ({ type: "structureDestroyed"; id: number; w: number; h: number } & Site)
  | ({ type: "structureSold"; id: number; w: number; h: number; refund: number } & Site)
  | { type: "buildComplete"; id: number }
  | { type: "structureReady"; itemId: number; player: number }
  | { type: "slabPlaced"; player: number; x: number; y: number }
  | { type: "victory"; player: number }
  | { type: "defeat"; player: number }
  | { type: "commandRejected"; reason: RejectReason; player: number }
  | { type: "queueSkipped"; player: number };

export interface SubmergedWyrm {
  readonly def: number;
  readonly hp: number;
  readonly tileX: number;
  readonly tileY: number;
  readonly resurfaceTick: number;
}

export const NEUTRAL_SPEED_PER_MILLE = 1000;

export interface Player {
  id: number;
  factionId: string;
  supplies: number;
  powerProduced: number;
  powerUsed: number;
  isAI: boolean;
}

export interface WorldInit {
  width: number;
  height: number;
  seed: number;
  players: readonly Player[];
  tiles?: readonly Terrain[];
}

export interface EntitySpawn {
  def: number;
  kind: number;
  owner: number;
  x: number;
  y: number;
  hp: number;
}

export interface World {
  grid: Grid;
  store: EntityStore;
  paths: PathStore;
  players: Player[];
  tick: number;
  rngState: number;
  events: SimEvent[];
  production: ProductionState;
  vibration: Vibration;
  disturbance: Disturbance;
  battle: BattleState;
  submerged: SubmergedWyrm[];
  orderQueue: OrderQueues;
  unitSpeedPerMille: number[];
}

function applyTiles(grid: Grid, tiles: readonly Terrain[]): void {
  if (tiles.length !== grid.width * grid.height) {
    throw new Error(`tiles length ${tiles.length} does not match ${grid.width}x${grid.height}`);
  }
  for (let i = 0; i < tiles.length; i++) {
    grid.setTerrain(i % grid.width, Math.floor(i / grid.width), tiles[i]);
  }
}

export function createWorld(init: WorldInit): World {
  const grid = new Grid(init.width, init.height);
  if (init.tiles) applyTiles(grid, init.tiles);
  return {
    grid,
    store: new EntityStore(ENTITY_CAPACITY),
    paths: new PathStore(ENTITY_CAPACITY, init.width),
    players: init.players.map((player) => ({ ...player })),
    tick: 0,
    rngState: new Rng(init.seed).state,
    events: [],
    production: createProductionState(),
    vibration: new Vibration(init.width, init.height),
    disturbance: new Disturbance(init.width, init.height),
    battle: createBattleState(init.players.length),
    submerged: [],
    orderQueue: new OrderQueues(),
    unitSpeedPerMille: init.players.map(() => NEUTRAL_SPEED_PER_MILLE),
  };
}

export function spawnEntity(world: World, spawn: EntitySpawn): number {
  const id = world.store.alloc();
  world.store.def[id] = spawn.def;
  world.store.kind[id] = spawn.kind;
  world.store.owner[id] = spawn.owner;
  world.store.x[id] = spawn.x;
  world.store.y[id] = spawn.y;
  world.store.hp[id] = spawn.hp;
  if (spawn.kind === EntityKind.structure) noteStructureOwner(world.battle, spawn.owner);
  return id;
}

export function siteOf(world: World, id: number): Site {
  const { store } = world;
  return { owner: store.owner[id], ...tileOf(world, id) };
}

function destroyCargoOf(world: World, lifter: number): void {
  for (const id of [...world.store.alive()]) {
    if (world.store.carriedBy[id] !== lifter) continue;
    const site = siteOf(world, id);
    despawnEntity(world, id);
    world.events.push({ type: "unitDied", id, ...site });
  }
}

export function despawnEntity(world: World, id: number): void {
  world.store.free(id);
  world.paths.clear(id);
  world.orderQueue.clear(id);
  destroyCargoOf(world, id);
}

export function drainEvents(world: World): SimEvent[] {
  return world.events.splice(0);
}
