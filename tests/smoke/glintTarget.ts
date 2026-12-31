import type { Cdp } from "./cdp.ts";
import { glintPairs } from "./commandWire.ts";
import { visibleTiles } from "./lastSnapshot.ts";
import { colourAt, minimapColourAt, near } from "./glintPixels.ts";
import type { Point } from "./screenScan.ts";
import {
  amountOf,
  centreCameraOn,
  centrePixel,
  hover,
  MINIMAP_SAND_RGB,
  SAND_RGB,
  type MapSize,
} from "./tipProbe.ts";

const CANDIDATES = 6;

interface Candidate {
  readonly tile: number;
  readonly cell: Point;
  readonly amount: number;
}

export interface Chosen {
  readonly found?: Candidate;
  readonly why: string[];
}

const distanceBetween = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

async function candidates(page: Cdp, map: MapSize, base: Point): Promise<Candidate[]> {
  const known = Object.entries(await glintPairs(page));
  const visible = await visibleTiles(page);
  const seen = (tile: number): number => (visible === undefined || visible.has(tile) ? 0 : 1);
  return known
    .flatMap(([tile, amount]) =>
      amount !== undefined && amount > 0 ? [{ tile: Number(tile), amount }] : [],
    )
    .map(({ tile, amount }) => ({
      tile,
      amount,
      cell: { x: tile % map.width, y: Math.floor(tile / map.width) },
    }))
    .sort(
      (a, b) =>
        seen(a.tile) - seen(b.tile) ||
        distanceBetween(a.cell, base) - distanceBetween(b.cell, base),
    )
    .slice(0, CANDIDATES);
}

async function sightingProblem(
  page: Cdp,
  found: Candidate,
  map: MapSize,
): Promise<string | undefined> {
  await centreCameraOn(page, found.cell, map);
  const at = await centrePixel(page);
  const tip = await hover(page, at);
  const label = `tile ${JSON.stringify(found.cell)} wire ${String(found.amount)}`;
  if (amountOf(tip) !== found.amount) return `${label} but the tip read ${String(tip)}`;
  if (near(await colourAt(page, at), SAND_RGB)) return `${label} but the ground was drawn as sand`;
  const minimap = await minimapColourAt(page, found.cell);
  return near(minimap, MINIMAP_SAND_RGB) ? `${label} but the minimap showed sand` : undefined;
}

export async function chooseTile(page: Cdp, map: MapSize, base: Point): Promise<Chosen> {
  const listed = await candidates(page, map, base);
  const why = [`${String(listed.length)} glint tiles nearest the base, known from the wire`];
  for (const found of listed) {
    const problem = await sightingProblem(page, found, map);
    if (!problem) return { found, why };
    why.push(problem);
  }
  return { why };
}
