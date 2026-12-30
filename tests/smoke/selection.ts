import { writeFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { harvestOrderProblems } from "./harvestOrder.ts";
import { moveThenIdleProblems } from "./moveIdle.ts";
import { returnOrderProblems } from "./returnOrder.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, drag, scan, SCAN_WIDTH } from "./screenScan.ts";

const FROM = { x: 40, y: 60 };
const TO = { x: SCAN_WIDTH, y: 520 };
const EMPTY_GROUND = { x: SCAN_WIDTH, y: 540 };
const RING_RGB = [122, 212, 138];
const MIN_RING_PIXELS = 20;
const SETTLE_MS = 250;
const READ_PANEL = `(() => {
  const panel = document.querySelector("#ui .ui-selection");
  return panel && !panel.hidden ? panel.textContent : null;
})()`;

async function saveShot(page: Cdp, path: string | undefined): Promise<void> {
  if (!path) return;
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path, Buffer.from(String(shot.data), "base64"));
}

async function selectionShown(page: Cdp): Promise<string[]> {
  await click(page, EMPTY_GROUND, "left");
  await sleep(SETTLE_MS);
  const before = await scan(page, RING_RGB);
  await drag(page, FROM, TO);
  await sleep(SETTLE_MS);
  const after = await scan(page, RING_RGB);
  const panel = await evaluate(page, READ_PANEL);
  await saveShot(page, process.env.SMOKE_SELECTION_SCREENSHOT);
  const problems: string[] = [];
  if (before.count >= MIN_RING_PIXELS)
    problems.push("selection rings were drawn with nothing selected");
  if (after.count < MIN_RING_PIXELS) problems.push("a real box select drew no selection rings");
  if (typeof panel !== "string" || !/selected|Health/.test(panel))
    problems.push(`the selection panel read "${String(panel)}" after a box select`);
  return problems;
}

export async function selectionProblems(page: Cdp): Promise<string[]> {
  await sendControl(page, { type: "control", action: "resume" });
  const problems = await selectionShown(page);
  problems.push(...(await harvestOrderProblems(page)));
  problems.push(...(await returnOrderProblems(page)));
  problems.push(...(await moveThenIdleProblems(page)));
  return problems;
}
