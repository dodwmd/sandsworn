import type { Cdp } from "./cdp.ts";
import { glintPairs } from "./commandWire.ts";
import { ownUnitDump, ownUnitRows, workingRowsSeen } from "./harvesterPick.ts";
import {
  harvestersAmong,
  idsByDef,
  interiorTiles,
  learnHarvesterDefs,
  leastGlint,
  lostIds,
  nearestTiles,
  orderedAlive,
  type Tile,
  type UnitRow,
} from "./miningPlan.ts";
import { THOUSANDTHS_PER_TILE } from "../../src/sim/fixed.ts";
import { evaluate } from "./page.ts";
import type { Point } from "./screenScan.ts";
import { runUntil, type RunResult } from "./simTicks.ts";

const NEAR_TILES = 6;

interface SeenEvent {
  tick: number;
  type: string;
  id?: number;
  reason?: string;
  x?: number;
  y?: number;
}

export interface Field {
  readonly centre: Point;
  readonly base: Point;
  readonly mapWidth: number;
}

interface Mining {
  defs: number[];
  ordered: number[];
  gone: boolean;
  eventsFrom: number;
  startedAt: number;
  probed: boolean;
  tiles: Tile[];
  emptied?: Tile;
}

export async function post(page: Cdp, cmds: object[]): Promise<void> {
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
  const tile = (milli: number | undefined): string =>
    String(Math.round((milli ?? 0) / THOUSANDTHS_PER_TILE));
  const at = event.x === undefined ? "" : `(${tile(event.x)},${tile(event.y)})`;
  return `${event.type}@${String(event.tick)}${subject}${reason}${at}`;
}

export async function eventsText(page: Cdp, from: number): Promise<string> {
  return `events [${(await eventsFrom(page, from)).map(describeEvent).join(" ")}]`;
}

export const eventCount = async (page: Cdp): Promise<number> =>
  ((await evaluate(page, "window.__simEvents.length")) as number | undefined) ?? 0;

async function emptiedOf(page: Cdp, tiles: Tile[]): Promise<Tile | undefined> {
  const pairs = await glintPairs(page);
  return tiles.find((tile) => pairs[String(tile.tile)] === 0);
}

async function probeOrders(page: Cdp, rows: UnitRow[], at: Point): Promise<void> {
  const orders = idsByDef(rows).map((unitIds) => ({ type: "harvest", unitIds, x: at.x, y: at.y }));
  await post(page, orders);
}

async function orderTarget(
  page: Cdp,
  mining: Mining,
  rows: UnitRow[],
  field: Field,
): Promise<void> {
  const interior = interiorTiles(await glintPairs(page), field.mapWidth);
  mining.tiles = nearestTiles(interior, field.base, NEAR_TILES);
  const target = leastGlint(mining.tiles);
  if (!target) return;
  mining.ordered = harvestersAmong(rows, mining.defs);
  const { x, y } = target.cell;
  await post(page, [{ type: "harvest", unitIds: mining.ordered, x, y }]);
  mining.eventsFrom = await eventCount(page);
}

async function harvestersGone(page: Cdp, mining: Mining, rows: UnitRow[]): Promise<boolean> {
  if (mining.defs.length === 0) return false;
  const harvesters = harvestersAmong(rows, mining.defs);
  const lost = lostIds(await eventsFrom(page, mining.eventsFrom));
  const asked = mining.ordered.length > 0 ? mining.ordered : harvesters;
  return orderedAlive(asked, harvesters, lost).length === 0;
}

async function poll(page: Cdp, mining: Mining, field: Field): Promise<boolean> {
  const rows = await ownUnitRows(page);
  mining.defs = learnHarvesterDefs(mining.defs, [...rows, ...(await workingRowsSeen(page))]);
  if (!mining.probed) {
    mining.probed = true;
    await probeOrders(page, rows, field.centre);
    return false;
  }
  if (mining.tiles.length === 0) await orderTarget(page, mining, rows, field);
  mining.emptied = await emptiedOf(page, mining.tiles);
  if (mining.emptied) return true;
  mining.gone = await harvestersGone(page, mining, rows);
  return mining.gone;
}

async function failure(page: Cdp, run: RunResult, mining: Mining): Promise<string> {
  const pairs = await glintPairs(page);
  const left = mining.tiles.map(
    (t) => `${JSON.stringify(t.cell)} ${String(t.amount)}->${String(pairs[String(t.tile)])}`,
  );
  const alive = harvestersAmong(await ownUnitRows(page), mining.defs);
  const why = mining.gone
    ? "every harvester was lost"
    : `no interior glint tile emptied (${run.end})`;
  const head = `${why} after ${String(run.ticks)} ticks`;
  const ids = `ordered ${JSON.stringify(mining.ordered)}, harvesters alive ${JSON.stringify(alive)}, defs ${JSON.stringify(mining.defs)}`;
  const dump = (await ownUnitDump(page)).join(" ");
  return `${head}: tiles [${left.join(" ")}], ${ids}, ${await eventsText(page, mining.startedAt)}, entities id/def/state/hp/owner/kind [${dump}]`;
}

export async function mineOut(page: Cdp, field: Field, budget: number): Promise<Tile | string> {
  const startedAt = await eventCount(page);
  const mining: Mining = {
    defs: [],
    ordered: [],
    gone: false,
    eventsFrom: startedAt,
    startedAt,
    probed: false,
    tiles: [],
  };
  const run = await runUntil(page, budget, () => poll(page, mining, field));
  return mining.emptied ?? (await failure(page, run, mining));
}
