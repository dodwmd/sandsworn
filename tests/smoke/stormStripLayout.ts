import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { STORM_STRIP_PROBE } from "./stormStripProbe.ts";

const VIEWPORTS = [
  { width: 500, height: 434 },
  { width: 520, height: 577 },
  { width: 800, height: 600 },
  { width: 1280, height: 434 },
  { width: 1280, height: 577 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];
const SETTLE_MS = 200;

async function measure(page: Cdp, width: number, height: number): Promise<string[]> {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(SETTLE_MS);
  const found = (await evaluate(page, STORM_STRIP_PROBE)) as string[];
  return found.map((problem) => `${String(width)}x${String(height)}: ${problem}`);
}

export async function stormStripLayoutProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height } of VIEWPORTS) problems.push(...(await measure(page, width, height)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  return problems;
}
