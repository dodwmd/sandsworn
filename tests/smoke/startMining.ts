import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import {
  commandAfter,
  ownersOf,
  recordWire,
  sentCommands,
  waitFor,
  workingIds,
  type Command,
} from "./commandWire.ts";
import { parseGlint } from "./economy.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { markersMoveProblems, markersStillProblems, minimapSignature } from "./readability.ts";
import { click, drag, scan, SCAN_WIDTH } from "./screenScan.ts";

export const MINING_HINT = "Right-click glint to start mining (scout to find it)";
const GLINT_RGB = [223, 128, 32];
const LOCAL_PLAYER = 0;
const FROM = { x: 40, y: 60 };
const TO = { x: SCAN_WIDTH, y: 520 };
const SCOUT_AT = { x: 900, y: 150 };
const SCOUT_SPEED = 4;
const NORMAL_SPEED = 1;
const SCOUT_MS = 10000;
const IDLE_WATCH_MS = 3000;
const ORDER_WAIT_MS = 3000;
const HINT_GONE_MS = 5000;
const MOVE_WAIT_MS = 3000;
const LEVEL = "src/data/levels/level-01.json";
const READ_NOTICE = `document.querySelector("#ui .ui-hud-hint:not([hidden])")?.textContent ?? ""`;
const READ_GLINT = `document.querySelector("#ui .ui-hud-glint")?.textContent ?? null`;

export interface StartReport {
  readonly hint: string;
  readonly glint: number | undefined;
  readonly startingGlint: number;
  readonly ownWorking: readonly number[];
}

export function idleStartProblems(report: StartReport): string[] {
  const problems: string[] = [];
  if (report.hint !== MINING_HINT)
    problems.push(`the HUD hint at battle start read "${report.hint}", not "${MINING_HINT}"`);
  if (report.ownWorking.length > 0)
    problems.push("a player harvester worked before it was given any order");
  if (report.glint !== report.startingGlint)
    problems.push(
      `glint read ${String(report.glint)} with no order given, expected the starting ${String(report.startingGlint)}`,
    );
  return problems;
}

export function startingGlint(): number {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as { startingSupplies: number };
  return level.startingSupplies;
}

async function ownWorking(page: Cdp): Promise<number[]> {
  const owners = await ownersOf(page);
  return (await workingIds(page)).filter((id) => owners[String(id)] === LOCAL_PLAYER);
}

async function startReport(page: Cdp): Promise<StartReport> {
  return {
    hint: String(await evaluate(page, READ_NOTICE)),
    glint: parseGlint(await evaluate(page, READ_GLINT)),
    startingGlint: startingGlint(),
    ownWorking: await ownWorking(page),
  };
}

async function idleAtStartProblems(page: Cdp): Promise<string[]> {
  await recordWire(page);
  const before = await minimapSignature(page);
  await sleep(IDLE_WATCH_MS);
  return [
    ...idleStartProblems(await startReport(page)),
    ...markersStillProblems(before, await minimapSignature(page)),
  ];
}

async function scoutTowardGlint(page: Cdp): Promise<void> {
  await click(page, { x: SCAN_WIDTH, y: 540 }, "left");
  await drag(page, TO, FROM);
  await click(page, SCOUT_AT, "right");
  await sendControl(page, { type: "control", action: "speed", value: SCOUT_SPEED });
  await sleep(SCOUT_MS);
  await sendControl(page, { type: "control", action: "speed", value: NORMAL_SPEED });
}

async function orderGlint(page: Cdp): Promise<Command | undefined> {
  await scoutTowardGlint(page);
  const { spots } = await scan(page, GLINT_RGB);
  if (spots.length === 0) return undefined;
  const seen = (await sentCommands(page)).length;
  await click(page, spots[0], "right");
  return commandAfter(page, seen, "harvest", ORDER_WAIT_MS);
}

export function orderProblems(order: Command | undefined, hintAfter: string): string[] {
  if (!order) return ["a real right click on glint sent no harvest order from the idle start"];
  const problems: string[] = [];
  if ((order.unitIds ?? []).length === 0) problems.push("the harvest order named no harvesters");
  if (hintAfter === MINING_HINT) problems.push("the mining hint stayed after a harvest order");
  return problems;
}

async function hintGone(page: Cdp): Promise<boolean> {
  return waitFor(async () => (await evaluate(page, READ_NOTICE)) !== MINING_HINT, HINT_GONE_MS);
}

export async function startMiningProblems(page: Cdp): Promise<string[]> {
  const problems = await idleAtStartProblems(page);
  const before = await minimapSignature(page);
  const order = await orderGlint(page);
  await hintGone(page);
  problems.push(...orderProblems(order, String(await evaluate(page, READ_NOTICE))));
  if (order && !(await waitFor(async () => (await ownWorking(page)).length > 0, ORDER_WAIT_MS))) {
    problems.push("no player harvester began working after the harvest order");
  }
  await sleep(MOVE_WAIT_MS);
  problems.push(...markersMoveProblems(before, await minimapSignature(page)));
  return problems;
}
