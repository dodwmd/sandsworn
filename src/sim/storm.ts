import { fromInt, fmul } from "./fixed";

interface StormDirection {
  readonly x: number;
  readonly y: number;
}

export interface StormSchedule {
  readonly startTick: number;
  readonly warningTicks: number;
  readonly durationTicks: number;
  readonly direction: StormDirection;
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
  return fromInt(Math.max(0, tick - schedule.startTick));
}

function projection(direction: StormDirection, cell: StormCell): number {
  return fmul(fromInt(cell.x), direction.x) + fmul(fromInt(cell.y), direction.y);
}

function inFrontBand(schedule: StormSchedule, tick: number, cell: StormCell): boolean {
  const front = frontDistance(schedule, tick);
  const along = projection(schedule.direction, cell);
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
