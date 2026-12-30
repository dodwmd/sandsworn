import type { Cdp } from "./cdp.ts";
import {
  glintPairs,
  presentOwnIds,
  sendCommands,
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

async function idleHarvesters(page: Cdp, tried: ReadonlySet<number>): Promise<number[]> {
  const [states, worked, present] = [
    await statesOf(page),
    await workingIds(page),
    await presentOwnIds(page, LOCAL_PLAYER),
  ];
  return present.filter(
    (id) => !tried.has(id) || (worked.includes(id) && (states[String(id)] ?? 0) === 0),
  );
}

async function orderHarvesters(page: Cdp, tried: Set<number>, target: Candidate): Promise<void> {
  const ids = await idleHarvesters(page, tried);
  for (const id of ids) tried.add(id);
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
  const tried = new Set<number>();
  let tile: number | undefined;
  await resumeAtMiningSpeed(page);
  const waited = await waitTicks(page, EMPTY_BUDGET, async () => {
    await orderHarvesters(page, tried, target);
    tile = emptiedSince(before, await glintPairs(page));
    return tile !== undefined;
  });
  const report = await unitReport(page, [...tried]);
  return { ...waited, tile, report };
}
