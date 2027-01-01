import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { recordWire } from "./commandWire.ts";
import { startFreshBattle } from "./freshBattle.ts";
import { recordLastSnapshot } from "./lastSnapshot.ts";
import { minedGroundProblems } from "./minedGround.ts";
import { distance, loadPlanData, miningBudget, nearestField } from "./miningPlan.ts";
import { eventCount, eventsText, mineOut, post, type Field } from "./miningRun.ts";
import { ownUnitRows } from "./harvesterPick.ts";
import { evaluate } from "./page.ts";
import type { Point } from "./screenScan.ts";
import { pauseSim, resetToNormalSpeed, runUntil } from "./simTicks.ts";
import { centreCameraOn, type MapSize } from "./tipProbe.ts";

const LOCAL_PLAYER = 0;
const UNIT_KIND = 1;
const CLEAR_TICKS = 400;
const CLEAR_DISTANCE = 3;
const LEVEL = "src/data/levels/level-01.json";

interface Level {
  readonly map: MapSize;
  readonly playerStart: Point;
  readonly glintFields: readonly Point[];
}

const NEAR_TILE_IDS = (cell: Point): string => `(() => {
  const e = window.__glintLast.entities;
  return Array.from(e.id).filter((id, row) =>
    e.owner[row] === ${String(LOCAL_PLAYER)} && e.kind[row] === ${String(UNIT_KIND)} &&
    Math.hypot(e.x[row] - ${String(cell.x + 0.5)}, e.y[row] - ${String(cell.y + 0.5)}) < ${String(CLEAR_DISTANCE)});
})()`;

const nearTileIds = async (page: Cdp, cell: Point): Promise<number[]> =>
  ((await evaluate(page, NEAR_TILE_IDS(cell))) as number[] | undefined) ?? [];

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

function fieldOf(level: Level): Field | undefined {
  const centre = nearestField(level.glintFields, level.playerStart);
  return centre && { centre, base: level.playerStart, mapWidth: level.map.width };
}

function budgetFor(level: Level, field: Field): number {
  const { width, height } = level.map;
  const data = loadPlanData();
  return miningBudget(data, {
    tileAmount: data.capacity,
    fromBase: distance(field.centre, field.base),
    mapDiagonal: Math.hypot(width, height),
  });
}

async function minedTileProblems(page: Cdp, level: Level): Promise<string[]> {
  const field = fieldOf(level);
  if (!field) return ["the level has no glint field"];
  const mined = await mineOut(page, field, budgetFor(level, field));
  if (typeof mined === "string") return [mined];
  const stuck = await moveEveryUnitAway(page, mined.cell, level.playerStart);
  if (stuck) return [stuck];
  await centreCameraOn(page, mined.cell, level.map);
  return minedGroundProblems(page, mined.cell);
}

export async function glintMinedProblems(page: Cdp): Promise<string[]> {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as Level;
  const notStarted = await startFreshBattle(page);
  if (notStarted) return [`a fresh battle could not be started for the mining step: ${notStarted}`];
  await recordWire(page);
  if (!(await recordLastSnapshot(page))) return ["no snapshot reached the page to mine against"];
  await pauseSim(page);
  try {
    return await minedTileProblems(page, level);
  } finally {
    await resetToNormalSpeed(page);
  }
}
