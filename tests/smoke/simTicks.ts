import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";

const POLL_MS = 100;
const STALLED_POLLS = 100;
const RUN_SPEED = 8;

export async function latestTick(page: Cdp): Promise<number> {
  return ((await evaluate(page, "window.__glintLast?.tick")) as number | undefined) ?? -1;
}

export async function pauseSim(page: Cdp): Promise<void> {
  await sendControl(page, { type: "control", action: "pause" });
}

export async function restoreSim(page: Cdp): Promise<void> {
  await sendControl(page, { type: "control", action: "speed", value: 1 });
  await sendControl(page, { type: "control", action: "resume" });
}

export async function runUntil(
  page: Cdp,
  tickBudget: number,
  done: () => Promise<boolean>,
): Promise<boolean> {
  const start = await latestTick(page);
  let last = start;
  let stalled = 0;
  await sendControl(page, { type: "control", action: "speed", value: RUN_SPEED });
  await sendControl(page, { type: "control", action: "resume" });
  try {
    while (!(await done())) {
      const now = await latestTick(page);
      if (now - start >= tickBudget) return false;
      stalled = now === last ? stalled + 1 : 0;
      if (stalled >= STALLED_POLLS) return false;
      last = now;
      await sleep(POLL_MS);
    }
    return true;
  } finally {
    await pauseSim(page);
  }
}
