import { readFileSync } from "node:fs";
import type { Point } from "./screenScan.ts";

export const MILLI = 1000;
const ROUTE_DETOUR = 2;
const DATA = "src/data";

export interface UnitRow {
  readonly id: number;
  readonly def: number;
  readonly state: number;
}

export interface Tile {
  readonly tile: number;
  readonly cell: Point;
  readonly amount: number;
}

export interface PlanData {
  readonly capacity: number;
  readonly rate: number;
  readonly unloadRate: number;
  readonly harvesterSpeed: number;
  readonly lifterSpeed: number;
  readonly reliefTicks: number;
}

interface UnitJson {
  id: string;
  speed: number;
  harvest?: { capacity: number; rate: number };
  lift?: object;
}

interface StructureJson {
  refine?: { unloadRate: number };
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(`${DATA}/${file}`, "utf8"));

export function loadPlanData(): PlanData {
  const units = readJson("units.json") as UnitJson[];
  const harvester = units.find((unit) => unit.harvest);
  const lifter = units.find((unit) => unit.lift);
  const refinery = (readJson("structures.json") as StructureJson[]).find((s) => s.refine);
  const rules = readJson("rules.json") as { replacementHarvester: { intervalTicks: number } };
  if (!harvester?.harvest || !lifter || !refinery?.refine)
    throw new Error("the data has no harvester, lifter or refinery to plan a mining wait from");
  return {
    capacity: harvester.harvest.capacity,
    rate: harvester.harvest.rate,
    unloadRate: refinery.refine.unloadRate,
    harvesterSpeed: harvester.speed,
    lifterSpeed: lifter.speed,
    reliefTicks: rules.replacementHarvester.intervalTicks,
  };
}

const travelTicks = (tiles: number, speed: number): number =>
  Math.ceil((tiles * ROUTE_DETOUR * MILLI) / speed);

export interface Trip {
  readonly tileAmount: number;
  readonly fromBase: number;
  readonly mapDiagonal: number;
}

/**
 * Worst case from the order to the tile at 0: finish an unload, walk out, fill up, walk home and
 * unload, walk out and mine the rest; plus, when no harvester is alive, one relief interval and the
 * lifter's flight across the map.
 */
export function miningBudget(data: PlanData, trip: Trip): number {
  const unload = Math.ceil(data.capacity / data.unloadRate);
  const walk = travelTicks(trip.fromBase, data.harvesterSpeed);
  const mine = Math.ceil(trip.tileAmount / data.rate);
  const cycle = unload + walk + mine + walk + unload + walk + mine;
  const relief = data.reliefTicks + travelTicks(trip.mapDiagonal / ROUTE_DETOUR, data.lifterSpeed);
  return cycle + relief;
}

export function learnHarvesterDefs(known: readonly number[], rows: readonly UnitRow[]): number[] {
  const learned = rows.filter(({ state }) => state !== 0).map(({ def }) => def);
  return [...new Set([...known, ...learned])];
}

export function harvestersAmong(units: readonly UnitRow[], defs: readonly number[]): number[] {
  return units.filter(({ def }) => defs.includes(def)).map(({ id }) => id);
}

export interface OrderView {
  readonly ordered: readonly number[];
  readonly harvesters: readonly number[];
  readonly lost: readonly number[];
}

export interface OrderDecision {
  readonly ordered: number[];
  readonly reorder?: number[];
}

export function orderDecision(view: OrderView): OrderDecision {
  const ordered = view.ordered.filter(
    (id) => view.harvesters.includes(id) && !view.lost.includes(id),
  );
  if (ordered.length > 0 || view.harvesters.length === 0) return { ordered };
  return { ordered: [...view.harvesters], reorder: [...view.harvesters] };
}

export function lostIds(events: readonly { type: string; id?: number }[]): number[] {
  return events
    .filter((e) => e.type === "unitDevoured" || e.type === "unitDied")
    .flatMap((e) => (e.id === undefined ? [] : [e.id]));
}

function cellOf(tile: number, width: number): Point {
  return { x: tile % width, y: Math.floor(tile / width) };
}

export function interiorTiles(
  pairs: Readonly<Record<string, number | undefined>>,
  width: number,
): Tile[] {
  const has = (tile: number): boolean => (pairs[String(tile)] ?? 0) > 0;
  const around = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => dy * width + dx));
  return Object.entries(pairs).flatMap(([name, amount]) => {
    const tile = Number(name);
    const interior = around.every((offset) => has(tile + offset));
    return interior && amount !== undefined ? [{ tile, amount, cell: cellOf(tile, width) }] : [];
  });
}

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function nearestTiles(tiles: readonly Tile[], base: Point, count: number): Tile[] {
  return [...tiles].sort((a, b) => distance(a.cell, base) - distance(b.cell, base)).slice(0, count);
}

export function leastGlint(tiles: readonly Tile[]): Tile | undefined {
  return [...tiles].sort((a, b) => a.amount - b.amount)[0];
}

export function idsByDef(rows: readonly UnitRow[]): number[][] {
  const groups = new Map<number, number[]>();
  for (const { id, def } of rows) groups.set(def, [...(groups.get(def) ?? []), id]);
  return [...groups.values()];
}

export function nearestField(fields: readonly Point[], base: Point): Point | undefined {
  return [...fields].sort((a, b) => distance(a, base) - distance(b, base))[0];
}
