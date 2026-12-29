import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { escape, mouse, pressButton, type Point } from "./slabs.ts";

const PLANT_LABEL = "Power Plant";
const POLL_MS = 250;
const BUILD_WAIT_MS = 60000;
const HOVER_SETTLE_MS = 30;
const SCAN = { x: [300, 940], y: [150, 470], step: 16 };
const NEEDED = ["Needs concrete", "Blocked by a structure"] as const;
const READ_LABEL = `(() => {
  const label = document.querySelector(".ui-placement-label");
  return label && !label.hidden ? label.textContent : null;
})()`;
const PLANT_READY = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  const plant = [...(panel?.querySelectorAll("button") ?? [])].find((b) => b.textContent.startsWith(${JSON.stringify(PLANT_LABEL)}));
  return plant?.textContent.includes("Ready") === true;
})()`;
const CANCEL_PLANT = `(() => {
  const rows = [...document.querySelectorAll(".ui-hud-entry")];
  const row = rows.find((r) => r.textContent.includes(${JSON.stringify(PLANT_LABEL)}));
  row?.querySelector(".ui-hud-cancel")?.click();
})()`;
const SCROLL_STRUCTURES_TO_TOP = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  if (panel) panel.scrollTop = 0;
})()`;

async function waitForReady(page: Cdp): Promise<boolean> {
  for (let waited = 0; waited < BUILD_WAIT_MS; waited += POLL_MS) {
    if ((await evaluate(page, PLANT_READY)) === true) return true;
    await sleep(POLL_MS);
  }
  return false;
}

function scanPoints(): Point[] {
  const points: Point[] = [];
  for (let y = SCAN.y[0]; y <= SCAN.y[1]; y += SCAN.step) {
    for (let x = SCAN.x[0]; x <= SCAN.x[1]; x += SCAN.step) points.push({ x, y });
  }
  return points;
}

async function reasonsSeen(page: Cdp): Promise<Set<string>> {
  const seen = new Set<string>();
  for (const at of scanPoints()) {
    await mouse(page, "mouseMoved", at);
    await sleep(HOVER_SETTLE_MS);
    const text = (await evaluate(page, READ_LABEL)) as string | null | undefined;
    if (text) seen.add(text);
    if (NEEDED.every((reason) => seen.has(reason))) break;
  }
  return seen;
}

export async function ghostReasonProblems(page: Cdp): Promise<string[]> {
  if (!(await pressButton(page, PLANT_LABEL))) return ["the Power Plant cannot be queued"];
  if (!(await waitForReady(page)))
    return ["the Power Plant for the ghost reason never became ready"];
  await pressButton(page, PLANT_LABEL);
  const seen = await reasonsSeen(page);
  await escape(page);
  const stillReady = (await evaluate(page, PLANT_READY)) === true;
  await evaluate(page, CANCEL_PLANT);
  await sleep(POLL_MS);
  await evaluate(page, SCROLL_STRUCTURES_TO_TOP);
  const missing = NEEDED.filter((reason) => !seen.has(reason));
  const problems = missing.map((reason) => `the placement ghost never said "${reason}"`);
  if (!stillReady) problems.push("Escape during placement lost the Ready Power Plant");
  return problems;
}
