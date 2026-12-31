import type { Cdp } from "./cdp.ts";
import { commandAfter, recordWire, sentCommands, waitFor } from "./commandWire.ts";
import { saveScreenshot } from "./failureShot.ts";
import { pressKey } from "./keys.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, scan, type Point } from "./screenScan.ts";

const FLAG_RGB = [242, 51, 217];
const MIN_FLAG_PIXELS = 12;
const GROUNDS: Point[] = [
  { x: 640, y: 410 },
  { x: 600, y: 430 },
  { x: 680, y: 430 },
  { x: 560, y: 400 },
  { x: 720, y: 400 },
  { x: 640, y: 350 },
];
const SWEEP = { x: [480, 860], y: [220, 380], step: 14 };
const SETTLE_MS = 250;
const BUILD_WAIT_MS = 90000;
const ORDER_WAIT_MS = 3000;
const KEY_R = 82;

const READ_STRUCTURE = `(() => {
  const panel = document.querySelector("#ui .ui-structure");
  return panel && !panel.hidden ? panel.textContent : null;
})()`;
const buttonCentre = (scope: string, label: string): string => `(() => {
  const panel = document.querySelector(${JSON.stringify(scope)});
  const button = panel && [...panel.querySelectorAll("button")]
    .find((b) => !b.hidden && b.textContent.startsWith(${JSON.stringify(label)}));
  if (!button) return null;
  button.scrollIntoView({ block: "nearest" });
  const box = button.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;
const buttonText = (scope: string, label: string): string => `(() => {
  const panel = document.querySelector(${JSON.stringify(scope)});
  const button = panel && [...panel.querySelectorAll("button")]
    .find((b) => b.textContent.startsWith(${JSON.stringify(label)}));
  return button ? button.textContent : null;
})()`;

const LIST_TOP = `(() => {
  const unit = document.querySelector("#ui .ui-structure-units button");
  return unit ? Math.round(unit.getBoundingClientRect().top) : null;
})()`;
const CLEAR_STATE = `(() => {
  const clear = document.querySelector("#ui .ui-structure-rally-clear");
  return clear && !clear.hidden ? { disabled: clear.disabled } : null;
})()`;

const STRUCTURES = '#ui section[aria-label="Structures"]';
const STRUCTURE_PANEL = "#ui .ui-structure";

const readPanel = async (page: Cdp): Promise<string | null> =>
  ((await evaluate(page, READ_STRUCTURE)) as string | null | undefined) ?? null;

async function leftClick(page: Cdp, at: Point): Promise<void> {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  await click(page, at, "left");
  await sleep(SETTLE_MS);
}

async function pressButton(page: Cdp, scope: string, label: string): Promise<boolean> {
  const at = (await evaluate(page, buttonCentre(scope, label))) as Point | null;
  if (!at) return false;
  await leftClick(page, at);
  return true;
}

function sweepPoints(): Point[] {
  const points: Point[] = [];
  for (let y = SWEEP.y[0]; y <= SWEEP.y[1]; y += SWEEP.step) {
    for (let x = SWEEP.x[0]; x <= SWEEP.x[1]; x += SWEEP.step) points.push({ x, y });
  }
  return points;
}

async function clickUntil(
  page: Cdp,
  done: (panel: string | null) => boolean,
): Promise<Point | undefined> {
  for (const at of sweepPoints()) {
    await leftClick(page, at);
    if (done(await readPanel(page))) return at;
  }
  return undefined;
}

const barracksText = (page: Cdp): Promise<unknown> =>
  evaluate(page, buttonText(STRUCTURES, "Barracks"));

const isReady = async (page: Cdp): Promise<boolean> =>
  ((await evaluate(page, buttonText(STRUCTURES, "Barracks"))) as string | null)?.includes(
    "Ready",
  ) === true;

async function placeBarracks(page: Cdp): Promise<Point | string> {
  if (!(await pressButton(page, STRUCTURES, "Barracks"))) return "the build list has no Barracks";
  if (!(await waitFor(() => isReady(page), BUILD_WAIT_MS)))
    return `the Barracks never got ready (${String(await barracksText(page))})`;
  await pressKey(page, "r", "KeyR", KEY_R);
  for (const at of sweepPoints()) {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
    await leftClick(page, at);
    if (!(await isReady(page))) return at;
  }
  return "no click on the slab placed the Barracks";
}

const flagPixels = async (page: Cdp): Promise<number> => (await scan(page, FLAG_RGB)).count;

async function rallyCommand(page: Cdp, seen: number): Promise<Point | undefined> {
  const command = await commandAfter(page, seen, "setRally", ORDER_WAIT_MS);
  return command?.x === undefined || command.y === undefined
    ? undefined
    : { x: command.x, y: command.y };
}

async function setRallyByRightClick(page: Cdp): Promise<{ cell?: Point; problems: string[] }> {
  const seen = (await sentCommands(page)).length;
  let cell: Point | undefined;
  for (const ground of GROUNDS) {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...ground });
    await click(page, ground, "right");
    cell = await rallyCommand(page, seen);
    if (cell) break;
  }
  if (!cell)
    return { problems: ["a real right click on ground sent no setRally for the Barracks"] };
  const sent = (await sentCommands(page)).slice(seen);
  const problems = sent.some((command) => command.type === "move")
    ? ["the right click with a structure selected also sent a unit move"]
    : [];
  await sleep(SETTLE_MS * 2);
  const panel = await readPanel(page);
  if (!panel?.includes(`Rally: ${String(cell.x)},${String(cell.y)}`)) {
    problems.push(`the panel read "${String(panel)}" after the rally was set`);
  }
  return { cell, problems };
}

async function flagProblems(page: Cdp, label: string, shown: boolean): Promise<string[]> {
  const count = await flagPixels(page);
  if (shown && count < MIN_FLAG_PIXELS) return [`no rally flag was drawn ${label}`];
  return !shown && count >= MIN_FLAG_PIXELS ? [`a rally flag was drawn ${label}`] : [];
}

async function otherStructureShowsNoFlag(page: Cdp): Promise<string[]> {
  const found = await clickUntil(page, (panel) => panel !== null && !panel.includes("Barracks"));
  if (!found) return ["no click selected a structure other than the Barracks"];
  const panel = await readPanel(page);
  const problems = await flagProblems(page, "for another structure", false);
  if (panel?.includes("Rally") === true)
    problems.push("a structure that trains nothing offered a rally");
  return problems;
}

async function stayedPutProblems(page: Cdp, topBefore: unknown): Promise<string[]> {
  const top = await evaluate(page, LIST_TOP);
  const clear = (await evaluate(page, CLEAR_STATE)) as { disabled: boolean } | null;
  return [
    ...(top === topBefore
      ? []
      : [`the unit list moved from ${String(topBefore)} to ${String(top)}`]),
    ...(clear?.disabled === true ? [] : ["Clear rally did not stay in place disabled"]),
  ];
}

async function clearRally(page: Cdp): Promise<string[]> {
  const seen = (await sentCommands(page)).length;
  const topBefore = await evaluate(page, LIST_TOP);
  if (!(await pressButton(page, STRUCTURE_PANEL, "Clear rally"))) {
    return ["the panel offered no Clear rally button while a rally was set"];
  }
  const sent = await commandAfter(page, seen, "clearRally", ORDER_WAIT_MS);
  const problems = sent ? [] : ["the Clear rally button sent no clearRally"];
  const panel = await readPanel(page);
  if (!panel?.includes("No rally")) problems.push(`the panel read "${String(panel)}" after clear`);
  problems.push(...(await flagProblems(page, "after the rally was cleared", false)));
  problems.push(...(await stayedPutProblems(page, topBefore)));
  return problems;
}

export async function rallyProblems(page: Cdp): Promise<string[]> {
  await recordWire(page);
  await sendControl(page, { type: "control", action: "resume" });
  const placed = await placeBarracks(page);
  if (typeof placed === "string") return [placed];
  const barracks = await clickUntil(page, (panel) => panel?.includes("Barracks") === true);
  if (!barracks) return ["no click selected the placed Barracks"];
  const problems = await flagProblems(page, "before any rally was set", false);
  if (!(await readPanel(page))?.includes("No rally"))
    problems.push("the panel did not read No rally");
  const { cell, problems: setProblems } = await setRallyByRightClick(page);
  problems.push(...setProblems);
  if (!cell) return problems;
  problems.push(...(await flagProblems(page, "for the selected Barracks", true)));
  const shot = process.env.SMOKE_RALLY_SCREENSHOT;
  if (shot) await saveScreenshot(page, shot);
  problems.push(...(await otherStructureShowsNoFlag(page)));
  await leftClick(page, barracks);
  problems.push(...(await clearRally(page)));
  return problems;
}
