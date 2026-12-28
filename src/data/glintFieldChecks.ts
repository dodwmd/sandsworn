import type { Report } from "./gameData";
import { describePoint, isOutside } from "./mapPoints";
import type { LevelDef } from "./schema";

type GlintField = LevelDef["glintFields"][number];

interface TiledMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly string[];
}

function countGlintTiles(map: TiledMap, field: GlintField): number {
  const lastY = Math.min(map.height - 1, field.y + field.radius);
  const lastX = Math.min(map.width - 1, field.x + field.radius);
  let count = 0;
  for (let y = Math.max(0, field.y - field.radius); y <= lastY; y++) {
    for (let x = Math.max(0, field.x - field.radius); x <= lastX; x++) {
      if (map.tiles[y * map.width + x] === "glint") count++;
    }
  }
  return count;
}

function problemsOf(map: TiledMap, field: GlintField): string[] {
  const glintTiles = countGlintTiles(map, field);
  const problems: string[] = [];
  if (glintTiles === 0) {
    problems.push(`no glint tile within radius ${String(field.radius)} of ${describePoint(field)}`);
  } else if (field.amount < glintTiles) {
    problems.push(`amount ${String(field.amount)} is below its ${String(glintTiles)} glint tiles`);
  }
  if (map.tiles[field.y * map.width + field.x] === "rock") {
    problems.push(`${describePoint(field)} is on rock`);
  }
  return problems;
}

export function checkGlintFields(
  fields: readonly GlintField[],
  map: TiledMap,
  path: string,
  report: Report,
): void {
  fields.forEach((field, index) => {
    if (isOutside(field, map)) return;
    for (const problem of problemsOf(map, field)) {
      report(`${path}.glintFields[${String(index)}]: ${problem}`);
    }
  });
}
