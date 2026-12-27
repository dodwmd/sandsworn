import type { Report } from "./gameData";
import type { LevelDef } from "./schema";

interface TiledMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly string[];
}

type SpawnPoint = LevelDef["wyrms"]["spawn"][number];

const describe = (point: SpawnPoint): string => `(${String(point.x)},${String(point.y)})`;

function isSandOrOutside(map: TiledMap, { x, y }: SpawnPoint): boolean {
  return x >= map.width || y >= map.height || map.tiles[y * map.width + x] === "sand";
}

function firstRepeat(spawn: readonly SpawnPoint[], index: number): number {
  const point = spawn[index];
  return spawn.findIndex((other, i) => i < index && other.x === point.x && other.y === point.y);
}

function problemAt(wyrms: LevelDef["wyrms"], map: TiledMap, index: number): string | undefined {
  const point = wyrms.spawn[index];
  if (!isSandOrOutside(map, point)) return `${describe(point)} is not sand`;
  const repeated = firstRepeat(wyrms.spawn, index);
  if (repeated >= 0) return `${describe(point)} repeats spawn[${String(repeated)}]`;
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
