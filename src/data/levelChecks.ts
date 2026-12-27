import type { Report } from "./gameData";
import type { LevelDef } from "./schema";
import { checkWyrms } from "./wyrmChecks";

type TiledLevel = LevelDef & { map: { tiles: string[]; width: number; height: number } };
interface Slab extends Point {
  w: number;
  h: number;
}
interface Point {
  x: number;
  y: number;
}

function isOutside(point: Point, map: TiledLevel["map"]): boolean {
  return point.x >= map.width || point.y >= map.height;
}

function describePoint(point: Point): string {
  return `(${String(point.x)},${String(point.y)})`;
}

function fieldHasGlint(map: TiledLevel["map"], field: Point & { radius: number }): boolean {
  const lastY = Math.min(map.height - 1, field.y + field.radius);
  const lastX = Math.min(map.width - 1, field.x + field.radius);
  for (let ty = Math.max(0, field.y - field.radius); ty <= lastY; ty++) {
    for (let tx = Math.max(0, field.x - field.radius); tx <= lastX; tx++) {
      if (map.tiles[ty * map.width + tx] === "glint") return true;
    }
  }
  return false;
}

function checkPlayerStart(level: TiledLevel, where: string, report: Report): void {
  const start = level.playerStart;
  if (isOutside(start, level.map)) {
    report(`${where}: player start ${describePoint(start)} is outside the map`);
  } else if (level.map.tiles[start.y * level.map.width + start.x] !== "rock") {
    report(`${where}: player start ${describePoint(start)} is not rock`);
  }
}

function checkPointsInMap(level: TiledLevel, path: string, report: Report): void {
  const points: [string, Point][] = [
    [`${path}.enemy.start`, level.enemy.start],
    ...level.glintFields.map((f, i): [string, Point] => [`${path}.glintFields[${String(i)}]`, f]),
    ...level.wyrms.spawn.map((p, i): [string, Point] => [`${path}.wyrms.spawn[${String(i)}]`, p]),
  ];
  for (const [label, point] of points) {
    if (isOutside(point, level.map)) report(`${label}: ${describePoint(point)} is outside the map`);
  }
}

function slabLabel(slab: Slab): string {
  return `slab at ${describePoint(slab)} ${String(slab.w)}x${String(slab.h)}`;
}

function firstNonRockTile(map: TiledLevel["map"], slab: Slab): Point | undefined {
  for (let y = slab.y; y < slab.y + slab.h; y++) {
    for (let x = slab.x; x < slab.x + slab.w; x++) {
      if (map.tiles[y * map.width + x] !== "rock") return { x, y };
    }
  }
  return undefined;
}

function checkSlab(map: TiledLevel["map"], slab: Slab, label: string, report: Report): void {
  if (isOutside({ x: slab.x + slab.w - 1, y: slab.y + slab.h - 1 }, map)) {
    report(`${label}: ${slabLabel(slab)} is outside the map`);
    return;
  }
  const bad = firstNonRockTile(map, slab);
  if (bad !== undefined) {
    report(`${label}: ${slabLabel(slab)} covers non-rock tile ${describePoint(bad)}`);
  }
}

function checkTiledLevel(level: TiledLevel, path: string, report: Report): void {
  const where = `${path} '${level.id}'`;
  checkPlayerStart(level, where, report);
  checkPointsInMap(level, path, report);
  checkWyrms(level.wyrms, level.map, path, report);
  level.startingSlabs.forEach((slab, i) => {
    checkSlab(level.map, slab, `${path}.startingSlabs[${String(i)}]`, report);
  });
  if (!level.glintFields.some((field) => fieldHasGlint(level.map, field))) {
    report(`${where}: no glint field has a glint tile within its radius`);
  }
}

export function checkLevelMaps(levels: LevelDef[], report: Report): void {
  levels.forEach((level, i) => {
    const path = `levels[${String(i)}]`;
    if ("tiles" in level.map) checkTiledLevel(level as TiledLevel, path, report);
    else report(`${path}.map: generator maps are not supported yet`);
  });
}
