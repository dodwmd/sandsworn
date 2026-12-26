import { fromInt, toInt } from "./fixed";
import type { Point } from "./pathfinding";
import { Rng } from "./rng";
import type { Grid } from "./terrain";
import type { VibrationPeak } from "./vibration";
import type { WyrmParams } from "./wyrmParams";
import type { World } from "./world";

const WyrmState = { Idle: 0, Roam: 1, Hunt: 2 } as const;
const ROAM_ATTEMPTS = 8;

function isOpenSand(grid: Grid, x: number, y: number): boolean {
  return grid.inBounds(x, y) && !grid.isSafe(x, y);
}

function stride(from: number, goal: number, budget: number): number {
  const delta = goal - from;
  return Math.sign(delta) * Math.min(Math.abs(delta), budget);
}

function tryMove(world: World, id: number, x: number, y: number): boolean {
  if (!isOpenSand(world.grid, toInt(x), toInt(y))) return false;
  world.store.x[id] = x;
  world.store.y[id] = y;
  return true;
}

function stepX(world: World, id: number, goalX: number, budget: number): number {
  const { x, y } = world.store;
  const delta = stride(x[id], fromInt(goalX), budget);
  return delta !== 0 && tryMove(world, id, x[id] + delta, y[id])
    ? budget - Math.abs(delta)
    : budget;
}

function stepY(world: World, id: number, goalY: number, budget: number): void {
  const { x, y } = world.store;
  const delta = stride(y[id], fromInt(goalY), budget);
  if (delta !== 0) tryMove(world, id, x[id], y[id] + delta);
}

function advance(world: World, id: number, goal: Point, budget: number): void {
  stepY(world, id, goal.y, stepX(world, id, goal.x, budget));
}

function pickRoamGoal(world: World, id: number, radius: number): Point | null {
  const rng = new Rng(world.rngState);
  const { x, y } = world.store;
  let goal: Point | null = null;
  for (let attempt = 0; attempt < ROAM_ATTEMPTS && goal === null; attempt++) {
    const candidate = {
      x: toInt(x[id]) + rng.int(-radius, radius),
      y: toInt(y[id]) + rng.int(-radius, radius),
    };
    if (isOpenSand(world.grid, candidate.x, candidate.y)) goal = candidate;
  }
  world.rngState = rng.state;
  return goal;
}

function reached(world: World, id: number): boolean {
  const { store } = world;
  return store.x[id] === fromInt(store.destX[id]) && store.y[id] === fromInt(store.destY[id]);
}

function beginRoam(world: World, id: number, radius: number): boolean {
  const goal = pickRoamGoal(world, id, radius);
  if (goal === null) return false;
  world.store.destX[id] = goal.x;
  world.store.destY[id] = goal.y;
  world.store.state[id] = WyrmState.Roam;
  return true;
}

function roam(world: World, id: number, params: WyrmParams): void {
  const { store } = world;
  const resting = store.state[id] !== WyrmState.Roam;
  if (resting && !beginRoam(world, id, params.roamRadius)) return;
  const before = { x: store.x[id], y: store.y[id] };
  advance(world, id, { x: store.destX[id], y: store.destY[id] }, params.roamSpeed);
  const stalled = store.x[id] === before.x && store.y[id] === before.y;
  if (stalled || reached(world, id)) store.state[id] = WyrmState.Idle;
}

function hunt(world: World, id: number, params: WyrmParams, peak: VibrationPeak): void {
  const { store } = world;
  store.state[id] = WyrmState.Hunt;
  store.destX[id] = peak.x;
  store.destY[id] = peak.y;
  advance(world, id, peak, params.huntSpeed);
}

export function moveWyrm(world: World, id: number, params: WyrmParams, peak: VibrationPeak): void {
  if (peak.value > 0) hunt(world, id, params, peak);
  else roam(world, id, params);
}
