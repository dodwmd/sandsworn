import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { glintPairs, recordWire, workingIds } from "./commandWire.ts";
import { emptiedProblems } from "./glintSand.ts";
import { recordLastSnapshot } from "./lastSnapshot.ts";
import { evaluate } from "./page.ts";
import type { Point } from "./screenScan.ts";
import { latestTick, pauseSim, restoreSim, runUntil } from "./simTicks.ts";
import { centreCameraOn, type MapSize } from "./tipProbe.ts";

const LOCAL_PLAYER = 0;
const UNIT_KIND = 1;
const MINE_TICKS = 1000;
const NEAR_TILES = 6;
const CLEAR_TICKS = 400;
const CLEAR_DISTANCE = 3;
const LEVEL = "src/data/levels/level-01.json";

interface Target {
  readonly tile: number;
  readonly cell: Point;
  readonly amount: number;
}

const OWN_UNITS = `(() => {
  const e = window.__glintLast.entities;
  return Array.from(e.id, (id, row) => ({ id, row }))
    .filter(({ row }) => e.owner[row] === ${String(LOCAL_PLAYER)} && e.kind[row] === ${String(UNIT_KIND)})
    .map(({ id }) => id);
})()`;

const NEAR_TILE = (cell: Point): string => `(() => {
  const e = window.__glintLast.entities;
  return Array.from(e.id).some((id, row) =>
    e.owner[row] === ${String(LOCAL_PLAYER)} && e.kind[row] === ${String(UNIT_KIND)} &&
    Math.hypot(e.x[row] - ${String(cell.x + 0.5)}, e.y[row] - ${String(cell.y + 0.5)}) < ${String(CLEAR_DISTANCE)});
})()`;

async function ownUnits(page: Cdp): Promise<number[]> {
  return ((await evaluate(page, OWN_UNITS)) as number[] | undefined) ?? [];
}

async function ownWorkers(page: Cdp): Promise<number[]> {
  const worked = new Set(await workingIds(page));
  return (await ownUnits(page)).filter((id) => worked.has(id));
}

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

async function moveEveryUnitAway(page: Cdp, cell: Point, base: Point): Promise<boolean> {
  const unitIds = await ownUnits(page);
  await post(page, [{ type: "move", unitIds, x: base.x, y: base.y }]);
  return runUntil(page, CLEAR_TICKS, async () => (await evaluate(page, NEAR_TILE(cell))) === false);
}

const WORKER_ROWS = (ids: number[]): string => `(() => {
  const e = window.__glintLast.entities;
  return ${JSON.stringify(ids)}.map((id) => {
    const row = Array.from(e.id).indexOf(id);
    if (row < 0) return id + "/gone";
    return [id, e.x[row].toFixed(1), e.y[row].toFixed(1), e.state[row], e.order[row], e.cargo[row], e.hp[row]].join("/");
  });
})()`;

async function firstEmptied(page: Cdp, targets: Target[]): Promise<Target | undefined> {
  const pairs = await glintPairs(page);
  return targets.find((target) => pairs[String(target.tile)] === 0);
}

async function mineOut(page: Cdp, targets: Target[], workers: number[]): Promise<Target | string> {
  const [first] = targets;
  const started = await latestTick(page);
  await post(page, [{ type: "harvest", unitIds: workers, x: first.cell.x, y: first.cell.y }]);
  const emptied = async (): Promise<boolean> => (await firstEmptied(page, targets)) !== undefined;
  if (await runUntil(page, MINE_TICKS, emptied))
    return (await firstEmptied(page, targets)) ?? first;
  const ticks = (await latestTick(page)) - started;
  const pairs = await glintPairs(page);
  const left = targets.map(
    (t) => `${JSON.stringify(t.cell)} ${String(t.amount)}->${String(pairs[String(t.tile)])}`,
  );
  const rows = (await evaluate(page, WORKER_ROWS(workers))) as string[] | undefined;
  return `no glint tile near the base emptied in ${String(ticks)} ticks after a harvest order for ${JSON.stringify(first.cell)}: tiles [${left.join(" ")}], harvesters id/x/y/state/order/cargo/hp [${(rows ?? []).join(" ")}]`;
}

async function minedTileProblems(page: Cdp, map: MapSize, base: Point): Promise<string[]> {
  const workers = await ownWorkers(page);
  if (workers.length === 0) return ["no own unit had worked, so none could be sent to mine"];
  const targets = await nearTargets(page, map, base);
  if (targets.length === 0) return ["no glint tile with glint left was named on the wire"];
  const mined = await mineOut(page, targets, workers);
  if (typeof mined === "string") return [mined];
  if (!(await moveEveryUnitAway(page, mined.cell, base)))
    return [
      `own units stayed within ${String(CLEAR_DISTANCE)} tiles of ${JSON.stringify(mined.cell)} after a move order`,
    ];
  await centreCameraOn(page, mined.cell, map);
  return emptiedProblems(page, mined.cell);
}

export async function glintMinedProblems(page: Cdp): Promise<string[]> {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as { map: MapSize; playerStart: Point };
  await recordWire(page);
  await restoreSim(page);
  if (!(await recordLastSnapshot(page))) return ["no snapshot reached the page to mine against"];
  await pauseSim(page);
  try {
    return await minedTileProblems(page, level.map, level.playerStart);
  } finally {
    await restoreSim(page);
  }
}
