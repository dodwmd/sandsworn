import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { glintPairs, recordWire } from "./commandWire.ts";
import { emptiedProblems } from "./glintSand.ts";
import { ownUnitRows } from "./harvesterPick.ts";
import { recordLastSnapshot } from "./lastSnapshot.ts";
import {
  distance,
  harvestersAmong,
  interiorTiles,
  learnHarvesterDefs,
  leastGlint,
  loadPlanData,
  lostIds,
  miningBudget,
  nearestTiles,
  orderDecision,
  type PlanData,
  type Tile,
} from "./miningPlan.ts";
import { evaluate } from "./page.ts";
import type { Point } from "./screenScan.ts";
import { pauseSim, resetToNormalSpeed, runUntil, type RunResult } from "./simTicks.ts";
import { centreCameraOn, type MapSize } from "./tipProbe.ts";

const LOCAL_PLAYER = 0;
const UNIT_KIND = 1;
const NEAR_TILES = 6;
const CLEAR_TICKS = 400;
const CLEAR_DISTANCE = 3;
const LEVEL = "src/data/levels/level-01.json";

interface Level {
  readonly map: MapSize;
  readonly playerStart: Point;
}

interface SeenEvent {
  tick: number;
  type: string;
  id?: number;
  reason?: string;
}

interface Mining {
  defs: number[];
  ordered: number[];
  reorders: number;
  eventsFrom: number;
  startedAt: number;
  emptied?: Tile;
}

const NEAR_TILE_IDS = (cell: Point): string => `(() => {
  const e = window.__glintLast.entities;
  return Array.from(e.id).filter((id, row) =>
    e.owner[row] === ${String(LOCAL_PLAYER)} && e.kind[row] === ${String(UNIT_KIND)} &&
    Math.hypot(e.x[row] - ${String(cell.x + 0.5)}, e.y[row] - ${String(cell.y + 0.5)}) < ${String(CLEAR_DISTANCE)});
})()`;

const nearTileIds = async (page: Cdp, cell: Point): Promise<number[]> =>
  ((await evaluate(page, NEAR_TILE_IDS(cell))) as number[] | undefined) ?? [];

async function post(page: Cdp, cmds: object[]): Promise<void> {
  const message = JSON.stringify({ type: "commands", cmds });
  await evaluate(page, `window.__simWorkers[0].postMessage(${message})`);
}

async function eventsFrom(page: Cdp, from: number): Promise<SeenEvent[]> {
  const script = `window.__simEvents.slice(${String(from)})`;
  return ((await evaluate(page, script)) as SeenEvent[] | undefined) ?? [];
}

function describeEvent(event: SeenEvent): string {
  const subject = event.id === undefined ? "" : `#${String(event.id)}`;
  const reason = event.reason === undefined ? "" : `:${event.reason}`;
  return `${event.type}@${String(event.tick)}${subject}${reason}`;
}

async function eventsText(page: Cdp, from: number): Promise<string> {
  return `events [${(await eventsFrom(page, from)).map(describeEvent).join(" ")}]`;
}

const eventCount = async (page: Cdp): Promise<number> =>
  ((await evaluate(page, "window.__simEvents.length")) as number | undefined) ?? 0;

async function moveEveryUnitAway(page: Cdp, cell: Point, base: Point): Promise<string | undefined> {
  const unitIds = (await ownUnitRows(page)).map(({ id }) => id);
  const seen = await eventCount(page);
  await post(page, [{ type: "move", unitIds, x: base.x, y: base.y }]);
  const near = async (): Promise<boolean> => (await nearTileIds(page, cell)).length === 0;
  const run = await runUntil(page, CLEAR_TICKS, near);
  if (run.end === "done") return undefined;
  const ids = JSON.stringify(await nearTileIds(page, cell));
  const where = `own units ${ids} stayed within ${String(CLEAR_DISTANCE)} tiles of ${JSON.stringify(cell)}`;
  return `${where} after a move order (${run.end} after ${String(run.ticks)} ticks, ${await eventsText(page, seen)})`;
}

async function emptiedOf(page: Cdp, tiles: Tile[]): Promise<Tile | undefined> {
  const pairs = await glintPairs(page);
  return tiles.find((tile) => pairs[String(tile.tile)] === 0);
}

async function keepOrdered(page: Cdp, mining: Mining, at: Point): Promise<void> {
  const rows = await ownUnitRows(page);
  mining.defs = learnHarvesterDefs(mining.defs, rows);
  const events = await eventsFrom(page, mining.eventsFrom);
  const harvesters = harvestersAmong(rows, mining.defs);
  const decision = orderDecision({ ordered: mining.ordered, harvesters, lost: lostIds(events) });
  mining.ordered = decision.ordered;
  if (!decision.reorder) return;
  await post(page, [{ type: "harvest", unitIds: decision.reorder, x: at.x, y: at.y }]);
  mining.reorders += 1;
  mining.eventsFrom += events.length;
}

async function mineFailure(
  page: Cdp,
  run: RunResult,
  tiles: Tile[],
  mining: Mining,
): Promise<string> {
  const pairs = await glintPairs(page);
  const left = tiles.map(
    (t) => `${JSON.stringify(t.cell)} ${String(t.amount)}->${String(pairs[String(t.tile)])}`,
  );
  const alive = harvestersAmong(await ownUnitRows(page), mining.defs);
  const head = `no glint tile near the base emptied (${run.end} after ${String(run.ticks)} ticks, ${String(mining.reorders)} orders)`;
  const ids = `ordered ${JSON.stringify(mining.ordered)}, harvesters alive ${JSON.stringify(alive)}`;
  return `${head}: tiles [${left.join(" ")}], ${ids}, ${await eventsText(page, mining.startedAt)}`;
}

async function mineOut(page: Cdp, tiles: Tile[], budget: number): Promise<Tile | string> {
  const target = leastGlint(tiles);
  if (!target) return "no glint tile with glint all around it was named on the wire";
  const startedAt = await eventCount(page);
  const mining: Mining = { defs: [], ordered: [], reorders: 0, eventsFrom: startedAt, startedAt };
  const run = await runUntil(page, budget, async () => {
    mining.emptied = await emptiedOf(page, tiles);
    if (!mining.emptied) await keepOrdered(page, mining, target.cell);
    return mining.emptied !== undefined;
  });
  return mining.emptied ?? (await mineFailure(page, run, tiles, mining));
}

async function nearInteriorTiles(page: Cdp, level: Level): Promise<Tile[]> {
  const interior = interiorTiles(await glintPairs(page), level.map.width);
  return nearestTiles(interior, level.playerStart, NEAR_TILES);
}

function budgetFor(data: PlanData, level: Level, tiles: Tile[]): number {
  const target = leastGlint(tiles);
  const { width, height } = level.map;
  return miningBudget(data, {
    tileAmount: Math.max(...tiles.map((tile) => tile.amount)),
    fromBase: target ? distance(target.cell, level.playerStart) : 0,
    mapDiagonal: Math.hypot(width, height),
  });
}

async function minedTileProblems(page: Cdp, level: Level): Promise<string[]> {
  const tiles = await nearInteriorTiles(page, level);
  const mined = await mineOut(page, tiles, budgetFor(loadPlanData(), level, tiles));
  if (typeof mined === "string") return [mined];
  const stuck = await moveEveryUnitAway(page, mined.cell, level.playerStart);
  if (stuck) return [stuck];
  await centreCameraOn(page, mined.cell, level.map);
  return emptiedProblems(page, mined.cell);
}

export async function glintMinedProblems(page: Cdp): Promise<string[]> {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as Level;
  await recordWire(page);
  await resetToNormalSpeed(page);
  if (!(await recordLastSnapshot(page))) return ["no snapshot reached the page to mine against"];
  await pauseSim(page);
  try {
    return await minedTileProblems(page, level);
  } finally {
    await resetToNormalSpeed(page);
  }
}
