import type { GameData, Report } from "./gameData";
import type { TiledMap } from "./mapPoints";
import type { FactionDef, LevelDef, StartingStructure, StructureDef } from "./schema";
import { housesFor, SEATS, type Seat } from "./seatHouses";
import { overlaps, placementProblem, type Rect } from "./startingFootprints";

interface Scope {
  readonly data: GameData;
  readonly map: TiledMap;
  readonly slabs: LevelDef["startingSlabs"];
  readonly seat: Seat;
  readonly path: string;
  readonly start: { readonly x: number; readonly y: number };
  readonly rivals: readonly Obstacle[];
}

interface Obstacle {
  readonly name: string;
  readonly rect: Rect;
}

interface Placed {
  readonly index: number;
  readonly entry: StartingStructure;
  readonly def: StructureDef;
  readonly rect: Rect;
}

type TiledLevel = LevelDef & { map: TiledMap };

function yardOf(data: GameData, house: FactionDef): StructureDef | undefined {
  return house.structures
    .map((id) => data.structures.get(id))
    .find((def) => def?.function === "yard");
}

function placeAll(scope: Scope, entries: readonly StartingStructure[]): Placed[] {
  return entries.flatMap((entry, index) => {
    const def = scope.data.structures.get(entry.structure);
    if (!def) return [];
    const rect = { x: entry.x, y: entry.y, ...def.footprint };
    return [{ index, entry, def, rect }];
  });
}

function describeAt({ entry }: Placed): string {
  return `'${entry.structure}' at (${String(entry.x)},${String(entry.y)})`;
}

function fieldingProblems(
  scope: Scope,
  entries: readonly StartingStructure[],
  houses: FactionDef[],
): string[] {
  return entries.flatMap((entry, index) => {
    const label = `${scope.path}[${String(index)}]`;
    if (!scope.data.structures.has(entry.structure)) {
      return [`${label}: structure '${entry.structure}' is not a structure`];
    }
    return houses
      .filter((house) => !house.structures.includes(entry.structure))
      .map(
        (house) =>
          `${label}: faction '${house.id}' cannot field starting structure '${entry.structure}'`,
      );
  });
}

function overlapTarget(
  scope: Scope,
  placed: Placed,
  earlier: Placed[],
  yard: Rect,
): string | undefined {
  if (overlaps(placed.rect, yard)) return "the yard";
  const own = earlier.find((each) => overlaps(placed.rect, each.rect));
  if (own) return `${scope.seat}[${String(own.index)}]`;
  return scope.rivals.find((rival) => overlaps(placed.rect, rival.rect))?.name;
}

function siteProblem(scope: Scope, placed: Placed[], yard: Rect): string[] {
  return placed.flatMap((each, position) => {
    const where = `${scope.path}[${String(each.index)}]`;
    const bad = placementProblem(scope.map, scope.slabs, each.rect);
    if (bad !== undefined) return [`${where}: ${describeAt(each)} ${bad}`];
    const target = overlapTarget(scope, each, placed.slice(0, position), yard);
    return target === undefined ? [] : [`${where}: ${describeAt(each)} overlaps ${target}`];
  });
}

function requirementProblems(scope: Scope, placed: Placed[], yard: StructureDef): string[] {
  const owned = new Set([yard.id, ...placed.map((each) => each.def.id)]);
  return placed.flatMap((each) =>
    each.def.requires
      .filter((id) => !owned.has(id))
      .map(
        (id) =>
          `${scope.path}[${String(each.index)}]: '${each.def.id}' requires '${id}', which the seat does not start with`,
      ),
  );
}

function powerProblems(scope: Scope, placed: Placed[], yard: StructureDef): string[] {
  const powers = [yard, ...placed.map((each) => each.def)].map((def) => def.power);
  const produced = powers.filter((p) => p > 0).reduce((sum, p) => sum + p, 0);
  const used = powers.filter((p) => p < 0).reduce((sum, p) => sum - p, 0);
  if (used <= produced) return [];
  return [`${scope.path}: draws ${String(used)} power but produces ${String(produced)}`];
}

function houseProblems(
  scope: Scope,
  entries: readonly StartingStructure[],
  house: FactionDef,
): string[] {
  const yard = yardOf(scope.data, house);
  if (!yard) return [];
  const placed = placeAll(scope, entries);
  const yardRect = { ...scope.start, ...yard.footprint };
  return [
    ...siteProblem(scope, placed, yardRect),
    ...requirementProblems(scope, placed, yard),
    ...powerProblems(scope, placed, yard),
  ];
}

function checkSeat(scope: Scope, level: TiledLevel, report: Report): void {
  const entries = level.startingStructures[scope.seat];
  if (entries.length === 0) return;
  const houses = housesFor(scope.data, level, scope.seat);
  const problems = new Set([
    ...fieldingProblems(scope, entries, houses),
    ...houses.flatMap((house) => houseProblems(scope, entries, house)),
  ]);
  problems.forEach((problem) => {
    report(problem);
  });
}

function startOf(level: LevelDef, seat: Seat): { x: number; y: number } {
  return seat === "player" ? level.playerStart : level.enemy.start;
}

function yardObstacles(data: GameData, level: LevelDef, seat: Seat): Obstacle[] {
  return housesFor(data, level, seat).flatMap((house) => {
    const yard = yardOf(data, house);
    if (!yard) return [];
    return [{ name: `the ${seat} yard`, rect: { ...startOf(level, seat), ...yard.footprint } }];
  });
}

function entryObstacles(data: GameData, level: LevelDef, seat: Seat): Obstacle[] {
  return level.startingStructures[seat].flatMap(({ structure, x, y }, index) => {
    const def = data.structures.get(structure);
    return def ? [{ name: `${seat}[${String(index)}]`, rect: { x, y, ...def.footprint } }] : [];
  });
}

function checkLevel(data: GameData, level: TiledLevel, index: number, report: Report): void {
  const base = { data, map: level.map, slabs: level.startingSlabs };
  const rivals = {
    player: yardObstacles(data, level, "enemy"),
    enemy: [...yardObstacles(data, level, "player"), ...entryObstacles(data, level, "player")],
  };
  for (const seat of SEATS) {
    const path = `levels[${String(index)}].startingStructures.${seat}`;
    const scope = { ...base, seat, start: startOf(level, seat), path, rivals: rivals[seat] };
    checkSeat(scope, level, report);
  }
}

export function checkStartingStructures(data: GameData, levels: LevelDef[], report: Report): void {
  levels.forEach((level, index) => {
    if ("tiles" in level.map) checkLevel(data, level as TiledLevel, index, report);
  });
}
