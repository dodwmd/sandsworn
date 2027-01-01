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
  orderDecision,
  type Tile,
  type UnitRow,
} from "./miningPlan.ts";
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
  reorders: number;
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
  const tile = (milli: number | undefined): string => String(Math.round((milli ?? 0) / 1000));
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

async function chooseTiles(page: Cdp, mining: Mining, field: Field): Promise<void> {
  const interior = interiorTiles(await glintPairs(page), field.mapWidth);
  mining.tiles = nearestTiles(interior, field.base, NEAR_TILES);
  if (mining.tiles.length > 0) mining.ordered = [];
}

async function keepOrdered(page: Cdp, mining: Mining, rows: UnitRow[], at: Point): Promise<void> {
  const events = await eventsFrom(page, mining.eventsFrom);
  const harvesters = harvestersAmong(rows, mining.defs);
  const decision = orderDecision({ ordered: mining.ordered, harvesters, lost: lostIds(events) });
  mining.ordered = decision.ordered;
  if (!decision.reorder) return;
  await post(page, [{ type: "harvest", unitIds: decision.reorder, x: at.x, y: at.y }]);
  mining.reorders += 1;
  mining.eventsFrom += events.length;
}

async function poll(page: Cdp, mining: Mining, field: Field): Promise<boolean> {
  const rows = await ownUnitRows(page);
  mining.defs = learnHarvesterDefs(mining.defs, [...rows, ...(await workingRowsSeen(page))]);
  if (!mining.probed) {
    mining.probed = true;
    await probeOrders(page, rows, field.centre);
    return false;
  }
  if (mining.tiles.length === 0) await chooseTiles(page, mining, field);
  mining.emptied = await emptiedOf(page, mining.tiles);
  if (mining.emptied) return true;
  await keepOrdered(page, mining, rows, leastGlint(mining.tiles)?.cell ?? field.centre);
  return false;
}

async function failure(page: Cdp, run: RunResult, mining: Mining): Promise<string> {
  const pairs = await glintPairs(page);
  const left = mining.tiles.map(
    (t) => `${JSON.stringify(t.cell)} ${String(t.amount)}->${String(pairs[String(t.tile)])}`,
  );
  const alive = harvestersAmong(await ownUnitRows(page), mining.defs);
  const head = `no interior glint tile near the base emptied (${run.end} after ${String(run.ticks)} ticks, ${String(mining.reorders)} re-orders)`;
  const ids = `ordered ${JSON.stringify(mining.ordered)}, harvesters alive ${JSON.stringify(alive)}, defs ${JSON.stringify(mining.defs)}`;
  const dump = (await ownUnitDump(page)).join(" ");
  return `${head}: tiles [${left.join(" ")}], ${ids}, ${await eventsText(page, mining.startedAt)}, entities id/def/state/hp/owner/kind [${dump}]`;
}

export async function mineOut(page: Cdp, field: Field, budget: number): Promise<Tile | string> {
  const startedAt = await eventCount(page);
  const mining: Mining = {
    defs: [],
    ordered: [],
    reorders: 0,
    eventsFrom: startedAt,
    startedAt,
    probed: false,
    tiles: [],
  };
  const run = await runUntil(page, budget, () => poll(page, mining, field));
  return mining.emptied ?? (await failure(page, run, mining));
}
