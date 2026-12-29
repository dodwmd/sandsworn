import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { readWorkerReport } from "./workerProbe.ts";

const MEASURE_MS = 1000;
const SETTLE_MS = 300;
const MIN_FAST_RATIO = 1.4;

async function latestTick(page: Cdp): Promise<number> {
  return (await readWorkerReport(page))?.snapshots.at(-1)?.tick ?? -1;
}

async function press(page: Cdp, label: string): Promise<boolean> {
  const script = `(() => {
    const b = [...document.querySelectorAll("#ui .ui-speed button")].find((x) => x.textContent === ${JSON.stringify(label)});
    b?.click();
    return Boolean(b);
  })()`;
  return (await evaluate(page, script)) === true;
}

async function ticksOver(page: Cdp, ms: number): Promise<number> {
  const before = await latestTick(page);
  await sleep(ms);
  return (await latestTick(page)) - before;
}

export async function speedProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  const found = [await press(page, "Pause")];
  await sleep(SETTLE_MS);
  if ((await ticksOver(page, MEASURE_MS)) !== 0) problems.push("Pause did not stop the sim ticks");
  found.push(await press(page, "1x"));
  await sleep(SETTLE_MS);
  const normal = await ticksOver(page, MEASURE_MS);
  found.push(await press(page, "2x"));
  await sleep(SETTLE_MS);
  const fast = await ticksOver(page, MEASURE_MS);
  found.push(await press(page, "1x"));
  if (found.includes(false)) return ["the battle view has no Pause, 1x and 2x speed buttons"];
  if (normal <= 0) problems.push("the sim did not run after Pause was left for 1x");
  if (fast < normal * MIN_FAST_RATIO) {
    problems.push(`2x ran ${String(fast)} ticks a second against ${String(normal)} at 1x`);
  }
  return problems;
}
