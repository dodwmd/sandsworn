import type { Report } from "./gameData";
import { describePoint, isOutside, type Point } from "./mapPoints";
import type { LevelDef } from "./schema";

interface TiledMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly string[];
}

function isOnRock(map: TiledMap, { x, y }: Point): boolean {
  return !isOutside({ x, y }, map) && map.tiles[y * map.width + x] === "rock";
}

function firstRepeat(spawn: readonly Point[], index: number): number {
  const point = spawn[index];
  return spawn.findIndex((other, i) => i < index && other.x === point.x && other.y === point.y);
}

function problemAt(wyrms: LevelDef["wyrms"], map: TiledMap, index: number): string | undefined {
  const point = wyrms.spawn[index];
  if (isOnRock(map, point)) return `${describePoint(point)} is on rock`;
  const repeated = firstRepeat(wyrms.spawn, index);
  if (repeated >= 0) return `${describePoint(point)} repeats spawn[${String(repeated)}]`;
  return undefined;
}

export function checkWyrms(
  wyrms: LevelDef["wyrms"],
  map: TiledMap,
  path: string,
  report: Report,
): void {
  if (wyrms.count > wyrms.spawn.length) {
    const spawnPoints = `${String(wyrms.spawn.length)} spawn points`;
    report(`${path}.wyrms: count ${String(wyrms.count)} exceeds ${spawnPoints}`);
  }
  wyrms.spawn.forEach((_, index) => {
    const problem = problemAt(wyrms, map, index);
    if (problem !== undefined) report(`${path}.wyrms.spawn[${String(index)}]: ${problem}`);
  });
}
