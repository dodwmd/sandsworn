import { EntityStore } from "./entities";
import { Rng } from "./rng";
import { Grid, type Terrain } from "./terrain";

const ENTITY_CAPACITY = 4096;

export type SimEvent =
  "wyrmWarning" | "unitDevoured" | "structureDestroyed" | "buildComplete" | "victory" | "defeat";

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
  players: Player[];
  tick: number;
  rngState: number;
  events: SimEvent[];
}

function applyTiles(grid: Grid, tiles: readonly Terrain[]): void {
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) grid.setTerrain(x, y, tiles[grid.idx(x, y)]);
  }
}

export function createWorld(init: WorldInit): World {
  const grid = new Grid(init.width, init.height);
  if (init.tiles) applyTiles(grid, init.tiles);
  return {
    grid,
    store: new EntityStore(ENTITY_CAPACITY),
    players: init.players.map((player) => ({ ...player })),
    tick: 0,
    rngState: new Rng(init.seed).state,
    events: [],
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
  return id;
}

export function despawnEntity(world: World, id: number): void {
  world.store.free(id);
}

export function drainEvents(world: World): SimEvent[] {
  return world.events.splice(0);
}
