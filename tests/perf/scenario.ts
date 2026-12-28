import { fromInt } from "../../src/sim/fixed";
import { findPath } from "../../src/sim/pathfinding";
import { Rng } from "../../src/sim/rng";
import { SpatialHash } from "../../src/sim/spatial";
import { Vibration } from "../../src/sim/vibration";
import { createWorld, spawnEntity, type World } from "../../src/sim/world";

const ANY_UNIT_DEF = 0;

const DEFAULT_SIZE = 96;
const DEFAULT_UNITS = 300;
const ROCK_PERCENT = 8;
const CELL_SIZE = 4;
const UNIT_HP = 100;
const UNIT_STRENGTH = 40;

export interface ScenarioOptions {
  readonly seed: number;
  readonly width?: number;
  readonly height?: number;
  readonly units?: number;
}

interface Source {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly goalX: number;
  readonly goalY: number;
}

export interface Scenario {
  readonly world: World;
  readonly sources: readonly Source[];
}

function scatterRocks(world: World, rng: Rng): void {
  const { grid } = world;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (rng.int(1, 100) <= ROCK_PERCENT) grid.setTerrain(x, y, "rock");
    }
  }
}

function openTile(world: World, rng: Rng): { x: number; y: number } {
  const { grid } = world;
  for (;;) {
    const x = rng.int(0, grid.width - 1);
    const y = rng.int(0, grid.height - 1);
    if (grid.terrain(x, y) !== "rock") return { x, y };
  }
}

function spawnSource(world: World, rng: Rng): Source {
  const start = openTile(world, rng);
  const goal = openTile(world, rng);
  const id = spawnEntity(world, {
    def: ANY_UNIT_DEF,
    kind: 0,
    owner: 0,
    x: fromInt(start.x),
    y: fromInt(start.y),
    hp: UNIT_HP,
  });
  return { id, ...start, goalX: goal.x, goalY: goal.y };
}

export function buildScenario(options: ScenarioOptions): Scenario {
  const width = options.width ?? DEFAULT_SIZE;
  const height = options.height ?? DEFAULT_SIZE;
  const rng = new Rng(options.seed);
  const world = createWorld({ width, height, seed: options.seed, players: [] });
  scatterRocks(world, rng);
  const sources = Array.from({ length: options.units ?? DEFAULT_UNITS }, () =>
    spawnSource(world, rng),
  );
  return { world, sources };
}

export function queryNeighbours(scenario: Scenario, radiusTiles: number): { found: number } {
  const { world, sources } = scenario;
  const hash = new SpatialHash(world.grid.width, world.grid.height, CELL_SIZE);
  for (const { id } of sources) hash.insert(id, world.store.x[id], world.store.y[id]);
  let found = 0;
  for (const { id } of sources) {
    found += hash.query(world.store.x[id], world.store.y[id], fromInt(radiusTiles)).length;
  }
  return { found };
}

export function routeAll(scenario: Scenario): { reachable: number; totalSteps: number } {
  const { grid } = scenario.world;
  const blocked = (x: number, y: number): boolean => grid.terrain(x, y) === "rock";
  let reachable = 0;
  let totalSteps = 0;
  for (const source of scenario.sources) {
    const path = findPath(
      grid,
      { x: source.x, y: source.y },
      { x: source.goalX, y: source.goalY },
      { blocked },
    );
    if (path.reachable) reachable++;
    totalSteps += path.steps.length;
  }
  return { reachable, totalSteps };
}

export function vibrateAll(scenario: Scenario): { peak: number; litCells: number } {
  const { grid } = scenario.world;
  const vibration = new Vibration(grid.width, grid.height);
  for (const { x, y } of scenario.sources) vibration.emit(x, y, UNIT_STRENGTH);
  vibration.decay();
  return {
    peak: vibration.strongest().value,
    litCells: vibration.cells.reduce((lit, value) => lit + (value > 0 ? 1 : 0), 0),
  };
}

function mix(hash: number, value: number): number {
  return (Math.imul(hash, 31) + value) | 0;
}

export function scenarioChecksum(scenario: Scenario): number {
  const { store } = scenario.world;
  let hash = 0;
  for (const { id } of scenario.sources) hash = mix(mix(hash, store.x[id]), store.y[id]);
  hash = mix(hash, routeAll(scenario).totalSteps);
  return mix(hash, queryNeighbours(scenario, 6).found);
}
