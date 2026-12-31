import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import {
  commandAfter,
  recordWire,
  sameIds,
  sentCommands,
  tilesOf,
  waitForWorkers,
  workingIds,
  type Command,
} from "./commandWire.ts";
import { scanGlint } from "./glintPixels.ts";
import { click } from "./screenScan.ts";

const ORDER_WAIT_MS = 3000;
const MAX_SPOTS = 6;
const GROUND = { x: 1000, y: 540 };
const LEVEL = "src/data/levels/level-01.json";

const GLINT_CHAR = "g";

function glintCells(): Set<number> {
  const { map } = JSON.parse(readFileSync(LEVEL, "utf8")) as { map: { rows: string[] } };
  const cells = new Set<number>();
  map.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === GLINT_CHAR) cells.add((y << 16) | x);
    }
  });
  return cells;
}

const isGlint = (cells: Set<number>, x: number, y: number): boolean => cells.has((y << 16) | x);

function standsOn(
  tiles: Awaited<ReturnType<typeof tilesOf>>,
  ids: number[],
  order: Command,
): boolean {
  return ids.some((id) => {
    const tile = tiles[String(id)];
    return tile !== undefined && tile[0] === order.x && tile[1] === order.y;
  });
}

async function selectedIds(page: Cdp): Promise<number[]> {
  const seen = (await sentCommands(page)).length;
  await click(page, GROUND, "right");
  return (await commandAfter(page, seen, "move", ORDER_WAIT_MS))?.unitIds ?? [];
}

function wireProblems(
  order: Command,
  selected: number[],
  working: number[],
  cells: Set<number>,
): string[] {
  const problems: string[] = [];
  const ids = order.unitIds ?? [];
  const expected = selected.filter((id) => working.includes(id));
  if (ids.length === 0 || !sameIds(ids, expected))
    problems.push("the harvest order did not name exactly the selected harvesters");
  if (!isGlint(cells, order.x ?? -1, order.y ?? -1))
    problems.push("the harvest order named a cell that is not glint");
  return problems;
}

export async function harvestOrderProblems(page: Cdp): Promise<string[]> {
  const { spots } = await scanGlint(page);
  if (spots.length === 0) return ["no glint tile was visible to right-click"];
  await recordWire(page);
  if (!(await waitForWorkers(page)))
    return ["no harvester was working, so no order could be checked"];
  const cells = glintCells();
  for (const spot of spots.slice(0, MAX_SPOTS)) {
    const seen = (await sentCommands(page)).length;
    const tiles = await tilesOf(page);
    await click(page, spot, "right");
    const order = await commandAfter(page, seen, "harvest", ORDER_WAIT_MS);
    if (!order) continue;
    if (standsOn(tiles, order.unitIds ?? [], order)) continue;
    return wireProblems(order, await selectedIds(page), await workingIds(page), cells);
  }
  return ["no real right click on a glint tile sent a harvest order from another tile"];
}
