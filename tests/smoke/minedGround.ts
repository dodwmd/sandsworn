import type { Cdp } from "./cdp.ts";
import { colourAt, minimapColourAt, nearShadeOf } from "./glintPixels.ts";
import { enclosedSandCells, type GridCell, type TipGrid } from "./groundGrid.ts";
import { sleep } from "./page.ts";
import type { Point } from "./screenScan.ts";
import { centrePixel, hover, MINIMAP_SAND_RGB, SAND_RGB } from "./tipProbe.ts";

const GRID_STEP_PX = 15;
const GRID_HALF = 4;
const HOVER_MS = 150;
const SETTLE_MS = 250;
const SETTLE_TRIES = 4;

interface Reading {
  readonly cells: GridCell[];
  readonly colours: number[][];
  readonly minimap: number[];
  readonly sandCount: number;
}

const offsets = Array.from({ length: 2 * GRID_HALF + 1 }, (_, i) => (i - GRID_HALF) * GRID_STEP_PX);

const pointOf = (centre: Point, { row, col }: GridCell): Point => ({
  x: centre.x + offsets[col],
  y: centre.y + offsets[row],
});

async function scanTips(page: Cdp, centre: Point): Promise<TipGrid> {
  const grid: (string | null)[][] = [];
  for (const dy of offsets) {
    const line: (string | null)[] = [];
    for (const dx of offsets)
      line.push(await hover(page, { x: centre.x + dx, y: centre.y + dy }, HOVER_MS));
    grid.push(line);
  }
  return grid;
}

async function read(page: Cdp, centre: Point, cell: Point): Promise<Reading> {
  const grid = await scanTips(page, centre);
  const cells = enclosedSandCells(grid);
  const colours: number[][] = [];
  for (const at of cells) colours.push(await colourAt(page, pointOf(centre, at)));
  const sandCount = grid.flat().filter((tip) => tip === "Sand").length;
  return { cells, colours, minimap: await minimapColourAt(page, cell), sandCount };
}

const settled = (reading: Reading): boolean =>
  reading.cells.length > 0 &&
  reading.colours.every((colour) => nearShadeOf(colour, SAND_RGB)) &&
  nearShadeOf(reading.minimap, MINIMAP_SAND_RGB);

function describe(cell: Point, reading: Reading): string {
  const found = `${String(reading.cells.length)} of ${String(reading.sandCount)} sand-tipped probes had glint on all four sides`;
  const drawn = JSON.stringify(reading.colours);
  return `the mined-out tile ${JSON.stringify(cell)} did not settle as sand: ${found}, ground colours there ${drawn}, minimap ${JSON.stringify(reading.minimap)}`;
}

export async function minedGroundProblems(page: Cdp, cell: Point): Promise<string[]> {
  const centre = await centrePixel(page);
  let reading = await read(page, centre, cell);
  for (let tries = 0; !settled(reading) && tries < SETTLE_TRIES; tries++) {
    await sleep(SETTLE_MS);
    reading = await read(page, centre, cell);
  }
  return settled(reading) ? [] : [describe(cell, reading)];
}
