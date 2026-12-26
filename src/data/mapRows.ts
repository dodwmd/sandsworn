import type { z } from "zod";

export const MAP_LEGEND = { ".": "sand", "#": "rock", g: "glint" } as const;

type LegendChar = keyof typeof MAP_LEGEND;
type Terrain = (typeof MAP_LEGEND)[LegendChar];

interface RowsMap {
  width: number;
  height: number;
  rows: string[];
}

function isLegendChar(char: string): char is LegendChar {
  return Object.hasOwn(MAP_LEGEND, char);
}

function rowProblem(row: string, width: number): string | undefined {
  if (row.length !== width) {
    return `row is ${String(row.length)} characters wide, expected ${String(width)}`;
  }
  const column = Array.from(row).findIndex((char) => !isLegendChar(char));
  if (column < 0) return undefined;
  return `unknown legend character '${row[column]}' at column ${String(column)}`;
}

export function expandRows(
  map: RowsMap,
  ctx: z.core.$RefinementCtx,
): { width: number; height: number; tiles: Terrain[] } {
  const issue = (message: string, path: (string | number)[]): void => {
    ctx.addIssue({ code: "custom", message, path });
  };
  if (map.rows.length !== map.height) {
    issue(`${String(map.rows.length)} rows, expected ${String(map.height)}`, ["rows"]);
  }
  map.rows.forEach((row, index) => {
    const problem = rowProblem(row, map.width);
    if (problem !== undefined) issue(problem, ["rows", index]);
  });
  const tiles = map.rows.flatMap((row) =>
    Array.from(row)
      .filter(isLegendChar)
      .map((char) => MAP_LEGEND[char]),
  );
  return { width: map.width, height: map.height, tiles };
}
