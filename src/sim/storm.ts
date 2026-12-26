import { fromInt, fmul } from "./fixed";

const FIXED_MAX = 0x7fffffff;

interface StormDirection {
  readonly x: number;
  readonly y: number;
}

/**
 * Units: unitDirection is a 16.16 unit vector; speed is 16.16 cells per tick;
 * startOffset is 16.16 cells along the direction; width is 16.16 cells (band thickness);
 * damagePerTick is an integer (hit points per tick); tick fields are integer ticks.
 */
export interface StormSchedule {
  readonly startTick: number;
  readonly warningTicks: number;
  readonly durationTicks: number;
  readonly unitDirection: StormDirection;
  readonly speed: number;
  readonly startOffset: number;
  readonly width: number;
  readonly damagePerTick: number;
}

export interface Shelter {
  readonly isRock: (x: number, y: number) => boolean;
  readonly isNearStructure: (x: number, y: number) => boolean;
}

export interface StormCell {
  readonly x: number;
  readonly y: number;
}

export type StormPhase = "idle" | "warning" | "active" | "done";

export function stormPhase(schedule: StormSchedule, tick: number): StormPhase {
  if (tick < schedule.startTick - schedule.warningTicks) return "idle";
  if (tick < schedule.startTick) return "warning";
  if (tick < schedule.startTick + schedule.durationTicks) return "active";
  return "done";
}

export function warningRemaining(schedule: StormSchedule, tick: number): number {
  const remaining = schedule.startTick - tick;
  return Math.min(schedule.warningTicks, Math.max(0, remaining));
}

export function frontDistance(schedule: StormSchedule, tick: number): number {
  const elapsedTicks = Math.max(0, tick - schedule.startTick);
  const travelled = elapsedTicks * schedule.speed;
  return Math.min(FIXED_MAX, schedule.startOffset + travelled);
}

function projection(direction: StormDirection, cell: StormCell): number {
  return fmul(fromInt(cell.x), direction.x) + fmul(fromInt(cell.y), direction.y);
}

function inFrontBand(schedule: StormSchedule, tick: number, cell: StormCell): boolean {
  const front = frontDistance(schedule, tick);
  const along = projection(schedule.unitDirection, cell);
  return along <= front && along > front - schedule.width;
}

function isSheltered(cell: StormCell, shelter: Shelter): boolean {
  return shelter.isRock(cell.x, cell.y) || shelter.isNearStructure(cell.x, cell.y);
}

export function exposure(
  schedule: StormSchedule,
  tick: number,
  cell: StormCell,
  shelter: Shelter,
): number {
  if (stormPhase(schedule, tick) !== "active") return 0;
  if (!inFrontBand(schedule, tick, cell)) return 0;
  return isSheltered(cell, shelter) ? 0 : schedule.damagePerTick;
}
