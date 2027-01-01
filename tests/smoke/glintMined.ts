import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { glintPairs, recordWire } from "./commandWire.ts";
import { emptiedProblems } from "./glintSand.ts";
import { harvesterDefs, ownHarvesters, ownUnitRows } from "./harvesterPick.ts";
import { recordLastSnapshot } from "./lastSnapshot.ts";
import { evaluate } from "./page.ts";
import type { Point } from "./screenScan.ts";
import { pauseSim, resetToNormalSpeed, runUntil, type RunResult } from "./simTicks.ts";
import { centreCameraOn, type MapSize } from "./tipProbe.ts";

const LOCAL_PLAYER = 0;
const UNIT_KIND = 1;
const MINE_TICKS = 1000;
const NEAR_TILES = 6;
const CLEAR_TICKS = 400;
const CLEAR_DISTANCE = 3;
const DEFS_TICKS = 600;
const LEVEL = "src/data/levels/level-01.json";

interface Target {
  readonly tile: number;
  readonly cell: Point;
  readonly amount: number;
}

interface Mining {
  ordered: number[];
  reorders: number;
  eventsFrom: number;
  emptied?: Target;
}

const NEAR_TILE_IDS = (cell: Point): string => `(() => {
  const e = window.__glintLast.entities;
  return Array.from(e.id).filter((id, row) =>
    e.owner[row] === ${String(LOCAL_PLAYER)} && e.kind[row] === ${String(UNIT_KIND)} &&
    Math.hypot(e.x[row] - ${String(cell.x + 0.5)}, e.y[row] - ${String(cell.y + 0.5)}) < ${String(CLEAR_DISTANCE)});
})()`;

const nearTileIds = async (page: Cdp, cell: Point): Promise<number[]> =>
  ((await evaluate(page, NEAR_TILE_IDS(cell))) as number[] | undefined) ?? [];

function knownTargets(pairs: Record<string, number | undefined>, map: MapSize): Target[] {
  return Object.entries(pairs).flatMap(([name, amount]) => {
    const tile = Number(name);
    if (amount === undefined || amount <= 0) return [];
    return [{ tile, amount, cell: { x: tile % map.width, y: Math.floor(tile / map.width) } }];
  });
}

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

async function nearTargets(page: Cdp, map: MapSize, base: Point): Promise<Target[]> {
  const targets = knownTargets(await glintPairs(page), map);
  targets.sort((a, b) => distance(a.cell, base) - distance(b.cell, base));
  return targets.slice(0, NEAR_TILES);
}

async function post(page: Cdp, cmds: object[]): Promise<void> {
  const message = JSON.stringify({ type: "commands", cmds });
  await evaluate(page, `window.__simWorkers[0].postMessage(${message})`);
}

interface SeenEvent {
  tick: number;
  type: string;
  id?: number;
  reason?: string;
}

function describeEvent(event: SeenEvent): string {
  const subject = event.id === undefined ? "" : `#${String(event.id)}`;
  return `${event.type}@${String(event.tick)}${subject}${event.reason ?? ""}`;
}

async function eventsSince(page: Cdp, from: number): Promise<string> {
  const events = (await evaluate(page, `window.__simEvents.slice(${String(from)})`)) as
    SeenEvent[] | undefined;
  return `events [${(events ?? []).map(describeEvent).join(" ")}]`;
}

const eventCount = async (page: Cdp): Promise<number> =>
  ((await evaluate(page, "window.__simEvents.length")) as number | undefined) ?? 0;

async function moveEveryUnitAway(page: Cdp, cell: Point, base: Point): Promise<string | undefined> {
  const unitIds = (await ownUnitRows(page)).map(({ id }) => id);
  const seen = await eventCount(page);
  await post(page, [{ type: "move", unitIds, x: base.x, y: base.y }]);
  const run = await runUntil(
    page,
    CLEAR_TICKS,
    async () => (await nearTileIds(page, cell)).length === 0,
  );
  if (run.end === "done") return undefined;
  const near = JSON.stringify(await nearTileIds(page, cell));
  const where = `own units ${near} stayed within ${String(CLEAR_DISTANCE)} tiles of ${JSON.stringify(cell)}`;
  return `${where} after a move order (${run.end} after ${String(run.ticks)} ticks, ${await eventsSince(page, seen)})`;
}

async function firstEmptied(page: Cdp, targets: Target[]): Promise<Target | undefined> {
  const pairs = await glintPairs(page);
  return targets.find((target) => pairs[String(target.tile)] === 0);
}

async function reorderWhenLost(page: Cdp, mining: Mining, at: Point): Promise<void> {
  const current = await ownHarvesters(page);
  mining.ordered = mining.ordered.filter((id) => current.includes(id));
  if (mining.ordered.length > 0 || current.length === 0) return;
  await post(page, [{ type: "harvest", unitIds: current, x: at.x, y: at.y }]);
  mining.ordered = current;
  mining.reorders += 1;
}

async function mineFailure(
  page: Cdp,
  run: RunResult,
  targets: Target[],
  mining: Mining,
): Promise<string> {
  const pairs = await glintPairs(page);
  const left = targets.map(
    (t) => `${JSON.stringify(t.cell)} ${String(t.amount)}->${String(pairs[String(t.tile)])}`,
  );
  const alive = JSON.stringify(await ownHarvesters(page));
  const head = `no glint tile near the base emptied (${run.end} after ${String(run.ticks)} ticks, ${String(mining.reorders)} re-orders)`;
  return `${head}: tiles [${left.join(" ")}], ordered ${JSON.stringify(mining.ordered)}, harvesters alive ${alive}, ${await eventsSince(page, mining.eventsFrom)}`;
}

async function mineOut(page: Cdp, targets: Target[]): Promise<Target | string> {
  const at = targets[0].cell;
  const seen = await eventCount(page);
  const mining: Mining = { ordered: [], reorders: 0, eventsFrom: seen };
  await reorderWhenLost(page, mining, at);
  if (mining.ordered.length === 0)
    return `no own harvester in the snapshot to order, ${await eventsSince(page, seen)}`;
  mining.reorders = 0;
  const run = await runUntil(page, MINE_TICKS, async () => {
    mining.emptied = await firstEmptied(page, targets);
    if (!mining.emptied) await reorderWhenLost(page, mining, at);
    return mining.emptied !== undefined;
  });
  return mining.emptied ?? (await mineFailure(page, run, targets, mining));
}

async function learnHarvesterDefs(page: Cdp): Promise<boolean> {
  if ((await harvesterDefs(page)).length > 0) return true;
  const run = await runUntil(page, DEFS_TICKS, async () => (await harvesterDefs(page)).length > 0);
  return run.end === "done";
}

async function minedTileProblems(page: Cdp, map: MapSize, base: Point): Promise<string[]> {
  if (!(await learnHarvesterDefs(page)))
    return ["no harvester was seen working, so none could be told apart by def"];
  const targets = await nearTargets(page, map, base);
  if (targets.length === 0) return ["no glint tile with glint left was named on the wire"];
  const mined = await mineOut(page, targets);
  if (typeof mined === "string") return [mined];
  const stuck = await moveEveryUnitAway(page, mined.cell, base);
  if (stuck) return [stuck];
  await centreCameraOn(page, mined.cell, map);
  return emptiedProblems(page, mined.cell);
}

export async function glintMinedProblems(page: Cdp): Promise<string[]> {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as { map: MapSize; playerStart: Point };
  await recordWire(page);
  await resetToNormalSpeed(page);
  if (!(await recordLastSnapshot(page))) return ["no snapshot reached the page to mine against"];
  await pauseSim(page);
  try {
    return await minedTileProblems(page, level.map, level.playerStart);
  } finally {
    await resetToNormalSpeed(page);
  }
}
