import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";

const POLL_MS = 100;
const STALLED_POLLS = 100;
const RUN_SPEED = 8;

export type RunEnd = "done" | "budget" | "stalled";

export interface RunResult {
  readonly end: RunEnd;
  readonly ticks: number;
}

export async function latestTick(page: Cdp): Promise<number> {
  return ((await evaluate(page, "window.__glintLast?.tick")) as number | undefined) ?? -1;
}

export async function pauseSim(page: Cdp): Promise<void> {
  await sendControl(page, { type: "control", action: "pause" });
}

export async function resetToNormalSpeed(page: Cdp): Promise<void> {
  await sendControl(page, { type: "control", action: "speed", value: 1 });
  await sendControl(page, { type: "control", action: "resume" });
}

async function watch(page: Cdp, budget: number, done: () => Promise<boolean>): Promise<RunResult> {
  const start = await latestTick(page);
  let last = start;
  let stalled = 0;
  for (;;) {
    const now = await latestTick(page);
    if (await done()) return { end: "done", ticks: now - start };
    if (now - start >= budget) return { end: "budget", ticks: now - start };
    stalled = now === last ? stalled + 1 : 0;
    if (stalled >= STALLED_POLLS) return { end: "stalled", ticks: now - start };
    last = now;
    await sleep(POLL_MS);
  }
}

export async function runUntil(
  page: Cdp,
  tickBudget: number,
  done: () => Promise<boolean>,
): Promise<RunResult> {
  await sendControl(page, { type: "control", action: "speed", value: RUN_SPEED });
  await sendControl(page, { type: "control", action: "resume" });
  try {
    return await watch(page, tickBudget, done);
  } finally {
    await pauseSim(page);
  }
}
