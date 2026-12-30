import type { Cdp } from "./cdp.ts";
import {
  glintPairs,
  presentOwnIds,
  sendCommands,
  simTick,
  statesOf,
  unitReport,
  waitTicks,
  workingIds,
  type Waited,
} from "./commandWire.ts";
import type { Candidate } from "./glintTarget.ts";
import { sendControl } from "./page.ts";

const LOCAL_PLAYER = 0;
const MINING_SPEED = 4;
const EMPTY_BUDGET = { ticks: 4000, wallMs: 240000 };

type Pairs = Record<string, number | undefined>;

export interface Mined extends Waited {
  readonly tile?: number;
  readonly report: string;
}

export const pause = (page: Cdp): Promise<void> =>
  sendControl(page, { type: "control", action: "pause" });

export async function resumeAtMiningSpeed(page: Cdp): Promise<void> {
  await sendControl(page, { type: "control", action: "speed", value: MINING_SPEED });
  await sendControl(page, { type: "control", action: "resume" });
}

function emptiedSince(before: Pairs, now: Pairs): number | undefined {
  const tile = Object.keys(now).find((key) => now[key] === 0 && (before[key] ?? 0) > 0);
  return tile === undefined ? undefined : Number(tile);
}

interface Attempts {
  count: number;
  tick: number;
}

const RETRY_TICKS = 150;
const UNPROVEN_ATTEMPTS = 8;

function mayRetry(tried: Attempts | undefined, now: number, worked: boolean): boolean {
  if (!tried) return true;
  return now - tried.tick >= RETRY_TICKS && (worked || tried.count < UNPROVEN_ATTEMPTS);
}

async function toOrder(page: Cdp, tried: ReadonlyMap<number, Attempts>): Promise<number[]> {
  const states = await statesOf(page);
  const worked = await workingIds(page);
  const now = await simTick(page);
  const present = await presentOwnIds(page, LOCAL_PLAYER);
  return present.filter(
    (id) => (states[String(id)] ?? 0) === 0 && mayRetry(tried.get(id), now, worked.includes(id)),
  );
}

async function orderHarvesters(
  page: Cdp,
  tried: Map<number, Attempts>,
  target: Candidate,
): Promise<void> {
  const ids = await toOrder(page, tried);
  const now = await simTick(page);
  for (const id of ids) tried.set(id, { count: (tried.get(id)?.count ?? 0) + 1, tick: now });
  const { x, y } = target.cell;
  await sendCommands(
    page,
    ids.map((id) => ({ type: "harvest", unitIds: [id], x, y })),
  );
}

export async function mineUntilATileEmpties(
  page: Cdp,
  target: Candidate,
  before: Pairs,
): Promise<Mined> {
  const tried = new Map<number, Attempts>();
  let tile: number | undefined;
  await resumeAtMiningSpeed(page);
  const waited = await waitTicks(page, EMPTY_BUDGET, async () => {
    await orderHarvesters(page, tried, target);
    tile = emptiedSince(before, await glintPairs(page));
    return tile !== undefined;
  });
  const report = await unitReport(page, [...tried.keys()]);
  return { ...waited, tile, report };
}
