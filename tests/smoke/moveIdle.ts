import type { Cdp } from "./cdp.ts";
import { commandAfter, sentCommands, statesOf, tilesOf, workingIds } from "./commandWire.ts";
import { sendControl, sleep } from "./page.ts";
import { click, drag, SCAN_WIDTH } from "./screenScan.ts";

const FROM = { x: 40, y: 60 };
const TO = { x: SCAN_WIDTH, y: 520 };
const GROUND = { x: 1000, y: 540 };
const ORDER_WAIT_MS = 3000;
const ARRIVAL_MS = 8000;
const SETTLE_MS = 1500;
const FAST = 4;
const NORMAL = 1;

type Tiles = Record<string, [number, number] | undefined>;

export interface MoveReport {
  readonly moved: readonly number[];
  readonly hadWorked: readonly number[];
  readonly states: Record<string, number | undefined>;
  readonly before: Tiles;
  readonly after: Tiles;
}

export function moveIdleProblems(report: MoveReport): string[] {
  const { moved, hadWorked, states, before, after } = report;
  const harvesters = moved.filter((id) => hadWorked.includes(id));
  if (harvesters.length === 0) return ["the move order named no harvester that had been working"];
  const working = harvesters.filter((id) => states[String(id)] !== 0);
  const drifting = harvesters.filter(
    (id) => before[String(id)]?.join() !== after[String(id)]?.join(),
  );
  const problems: string[] = [];
  if (working.length > 0)
    problems.push(`harvesters ${working.join(",")} resumed work after a move`);
  if (drifting.length > 0)
    problems.push(`harvesters ${drifting.join(",")} kept moving after a move`);
  return problems;
}

async function moveOrder(page: Cdp): Promise<number[]> {
  await click(page, GROUND, "left");
  await drag(page, FROM, TO);
  const seen = (await sentCommands(page)).length;
  await click(page, GROUND, "right");
  const order = await commandAfter(page, seen, "move", ORDER_WAIT_MS);
  return order?.unitIds ?? [];
}

export async function moveThenIdleProblems(page: Cdp): Promise<string[]> {
  const hadWorked = await workingIds(page);
  const moved = await moveOrder(page);
  await sendControl(page, { type: "control", action: "speed", value: FAST });
  await sleep(ARRIVAL_MS);
  await sendControl(page, { type: "control", action: "speed", value: NORMAL });
  const before = await tilesOf(page);
  await sleep(SETTLE_MS);
  const after = await tilesOf(page);
  const states = await statesOf(page);
  if (moved.length === 0) return ["a real right click on ground sent no move"];
  return moveIdleProblems({ moved, hadWorked, states, before, after });
}
