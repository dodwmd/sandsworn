import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { commandAfter, recordWire, sentCommands, type Command } from "./commandWire.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, drag, type Point } from "./screenScan.ts";
import { pauseSim } from "./workerProbe.ts";

const FROM = { x: 0.03, y: 0.08 };
const TO = { x: 0.78, y: 0.72 };
const EMPTY_GROUND = { x: 0.78, y: 0.75 };
const ATTACK_TARGET = { x: 0.5, y: 0.62 };
const WIRE_WAIT_MS = 3000;
const SETTLE_MS = 400;
const FRAME_GAP_MS = 300;
const FRAME_SETTLE_TRIES = 20;
const READ_PANEL = `(() => {
  const panel = document.querySelector("#ui .ui-selection");
  return panel && !panel.hidden ? panel.textContent : null;
})()`;

const KEYS = {
  hold: { code: "KeyH", key: "h", windowsVirtualKeyCode: 72 },
  attackMove: { code: "KeyF", key: "f", windowsVirtualKeyCode: 70 },
  idleHarvester: { code: "Period", key: ".", windowsVirtualKeyCode: 190 },
} as const;

async function press(page: Cdp, key: (typeof KEYS)[keyof typeof KEYS]): Promise<void> {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...key });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
}

async function viewportPoint(page: Cdp, fraction: Point): Promise<Point> {
  const size = (await evaluate(page, "[innerWidth, innerHeight]")) as [number, number];
  return { x: Math.round(size[0] * fraction.x), y: Math.round(size[1] * fraction.y) };
}

async function clickGround(page: Cdp): Promise<void> {
  await click(page, await viewportPoint(page, EMPTY_GROUND), "left");
}

async function selectEveryone(page: Cdp): Promise<void> {
  await clickGround(page);
  await drag(page, await viewportPoint(page, FROM), await viewportPoint(page, TO));
  await sleep(SETTLE_MS);
}

async function panelText(page: Cdp): Promise<string | null> {
  return (await evaluate(page, READ_PANEL)) as string | null;
}

async function saveShot(page: Cdp, path: string | undefined): Promise<void> {
  if (!path) return;
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path, Buffer.from(String(shot.data), "base64"));
}

async function holdProblems(page: Cdp): Promise<{ problems: string[]; held: number[] }> {
  const seen = (await sentCommands(page)).length;
  await press(page, KEYS.hold);
  const order = await commandAfter(page, seen, "holdPosition", WIRE_WAIT_MS);
  const held = order?.unitIds ?? [];
  await sleep(SETTLE_MS);
  const problems = held.length > 0 ? [] : ["H sent no holdPosition for the selected units"];
  return { problems, held };
}

function attackMoveWire(order: Command | undefined, held: number[]): string[] {
  if (!order) return ["F then a left click sent no attackMove"];
  const cellOk = Number.isInteger(order.x) && Number.isInteger(order.y);
  const ids = order.unitIds ?? [];
  const same = ids.length > 0 && ids.every((id) => held.includes(id));
  return cellOk && same
    ? []
    : ["the attackMove did not name only own units from the selection and a map cell"];
}

async function attackMoveProblems(page: Cdp, held: number[]): Promise<string[]> {
  const seen = (await sentCommands(page)).length;
  await press(page, KEYS.attackMove);
  const target = await viewportPoint(page, ATTACK_TARGET);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...target });
  await sleep(SETTLE_MS);
  const armedCursor = await evaluate(
    page,
    'getComputedStyle(document.querySelector("canvas")).cursor',
  );
  await click(page, target, "left");
  const problems = attackMoveWire(await commandAfter(page, seen, "attackMove", WIRE_WAIT_MS), held);
  if (armedCursor !== "crosshair")
    problems.push("the attack-move crosshair was not shown over the canvas after the mouse moved");
  const after = (await sentCommands(page)).length;
  await clickGround(page);
  await sleep(SETTLE_MS);
  if ((await sentCommands(page)).length !== after || (await panelText(page)) !== null)
    problems.push("attack-move stayed armed after one click");
  return problems;
}

async function idleKeyProblems(page: Cdp): Promise<string[]> {
  await clickGround(page);
  await press(page, KEYS.idleHarvester);
  await sleep(SETTLE_MS);
  const panel = await panelText(page);
  await saveShot(page, process.env.SMOKE_ORDER_KEYS_SCREENSHOT);
  if (panel === null || !/harvester/i.test(panel))
    return [`the idle harvester key selected "${String(panel)}", not a harvester`];
  return panel.includes("Holding position")
    ? []
    : [`a held harvester's panel did not say it holds position: "${panel}"`];
}

async function frameHash(page: Cdp): Promise<string> {
  await sleep(FRAME_GAP_MS);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  return createHash("sha256").update(String(shot.data)).digest("hex");
}

async function waitForStillFrames(page: Cdp): Promise<string[]> {
  let previous = await frameHash(page);
  for (let tries = 0; tries < FRAME_SETTLE_TRIES; tries++) {
    const current = await frameHash(page);
    if (current === previous) return [];
    previous = current;
  }
  return ["the view kept changing after the order keys step"];
}

export async function orderKeyProblems(page: Cdp): Promise<string[]> {
  await sendControl(page, { type: "control", action: "resume" });
  await recordWire(page);
  await selectEveryone(page);
  const hold = await holdProblems(page);
  const idle = await idleKeyProblems(page);
  await selectEveryone(page);
  const attack = await attackMoveProblems(page, hold.held);
  await pauseSim(page);
  const still = await waitForStillFrames(page);
  return [...hold.problems, ...idle, ...attack, ...still];
}
