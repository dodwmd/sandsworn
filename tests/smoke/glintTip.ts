import { readFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { commandAfter, recordWire, sentCommands, type Command } from "./commandWire.ts";
import { colourAt, minimapColourAt, near } from "./glintPixels.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, drag, scan, type Point } from "./screenScan.ts";

const LEVEL = "src/data/levels/level-01.json";
const GLINT_RGB = [223, 128, 32];
const SAND_RGB = [217, 186, 124];
const MINIMAP_GLINT_RGB = [232, 120, 40];
const MINIMAP_SAND_RGB = [214, 183, 118];
const FOG_RGB = [0, 0, 0];
const MINING_SPEED = 4;
const SETTLE_MS = 500;
const HOVER_MS = 250;
const ORDER_WAIT_MS = 3000;
const REVEAL_WAIT_MS = 20000;
const MINING_WAIT_MS = 60000;
const LEAVE_WAIT_MS = 8000;
const SHIFT = 8;
const BOX_HALF = { x: 330, y: 200 };
const DRAG_STEP = 40;
const FAR_CORNER = { x: 40, y: 40 };
const TIP_AMOUNT = /^Glint: (\d+)$/;

interface Level {
  playerStart: Point;
  glintFields: Point[];
  map: { width: number; height: number };
}

const READ_TIP = `(() => {
  const tip = document.querySelector('#ui [role="tooltip"]');
  return tip && !tip.hidden ? tip.textContent : null;
})()`;

const rectOf = (selector: string): string => `(() => {
  const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return [r.left, r.top, r.width, r.height];
})()`;

async function rect(page: Cdp, selector: string): Promise<number[]> {
  return ((await evaluate(page, rectOf(selector))) as number[] | undefined) ?? [0, 0, 0, 0];
}

async function readTip(page: Cdp): Promise<string | null> {
  return ((await evaluate(page, READ_TIP)) as string | null | undefined) ?? null;
}

async function hover(page: Cdp, at: Point): Promise<string | null> {
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    ...at,
    button: "none",
    buttons: 0,
  });
  await sleep(HOVER_MS);
  return readTip(page);
}

async function centreCameraOn(page: Cdp, cell: Point, map: Level["map"]): Promise<void> {
  const [left, top, width, height] = await rect(page, "#ui .ui-minimap");
  const at = {
    x: left + ((cell.x + 0.5) * width) / map.width,
    y: top + ((cell.y + 0.5) * height) / map.height,
  };
  await click(page, at, "left");
  await sleep(SETTLE_MS);
}

async function addToSelection(page: Cdp, from: Point, to: Point): Promise<void> {
  const held = { button: "left", buttons: 1, modifiers: SHIFT, clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...from, ...held });
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...to, ...held });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    ...to,
    ...held,
    buttons: 0,
  });
  await sleep(SETTLE_MS);
}

function boxAround(centre: Point): { from: Point; to: Point } {
  return {
    from: { x: centre.x - BOX_HALF.x, y: centre.y - BOX_HALF.y },
    to: { x: centre.x + BOX_HALF.x, y: centre.y + BOX_HALF.y },
  };
}

async function selectEveryOwnUnit(page: Cdp, level: Level, centre: Point): Promise<void> {
  const { from, to } = boxAround(centre);
  await centreCameraOn(page, level.playerStart, level.map);
  await click(page, FAR_CORNER, "left");
  await drag(page, from, to);
  await sleep(SETTLE_MS);
  await centreCameraOn(page, level.glintFields[0], level.map);
  await addToSelection(page, from, to);
}

async function untilGlintShows(page: Cdp, centre: Point): Promise<Point | undefined> {
  await click(page, centre, "right");
  for (let waited = 0; waited < REVEAL_WAIT_MS; waited += SETTLE_MS) {
    const { spots } = await scan(page, GLINT_RGB);
    if (spots.length > 0) return spots[0];
    await sleep(SETTLE_MS);
  }
  return undefined;
}

function amountOf(tip: string | null): number | undefined {
  const amount = TIP_AMOUNT.exec(tip ?? "")?.[1];
  return amount === undefined ? undefined : Number(amount);
}

async function untilTileEmpties(page: Cdp, spot: Point, first: number): Promise<number[]> {
  const seen = [first];
  for (let waited = 0; waited < MINING_WAIT_MS; waited += HOVER_MS) {
    const tip = await hover(page, spot);
    const amount = amountOf(tip);
    if (amount !== undefined && amount !== seen.at(-1)) seen.push(amount);
    if (tip === "Sand") return [...seen, 0];
  }
  return seen;
}

async function orderedHarvest(page: Cdp, spot: Point): Promise<Command | undefined> {
  await recordWire(page);
  const seen = (await sentCommands(page)).length;
  await click(page, spot, "right");
  return commandAfter(page, seen, "harvest", ORDER_WAIT_MS);
}

async function untilDrawnAsSand(page: Cdp, spot: Point): Promise<boolean> {
  for (let waited = 0; waited < LEAVE_WAIT_MS; waited += SETTLE_MS) {
    if (near(await colourAt(page, spot), SAND_RGB)) return true;
    await sleep(SETTLE_MS);
  }
  return false;
}

async function untilMinimapShows(page: Cdp, cell: Point, rgb: number[]): Promise<boolean> {
  for (let waited = 0; waited < LEAVE_WAIT_MS; waited += SETTLE_MS) {
    if (near(await minimapColourAt(page, cell), rgb)) return true;
    await sleep(SETTLE_MS);
  }
  return false;
}

async function emptiedProblems(page: Cdp, spot: Point, cell: Point): Promise<string[]> {
  const problems: string[] = [];
  if (!(await untilDrawnAsSand(page, spot)))
    problems.push("a mined-out glint tile was not drawn as sand");
  if (!(await untilMinimapShows(page, cell, MINIMAP_SAND_RGB)))
    problems.push("the minimap still showed the mined-out glint tile");
  return problems;
}

async function miningProblems(page: Cdp, spot: Point): Promise<string[]> {
  const first = amountOf(await hover(page, spot));
  if (first === undefined || first <= 0) return ["the tip over glint did not read 'Glint: N'"];
  if (!near(await colourAt(page, spot), GLINT_RGB))
    return ["a full glint tile was not drawn in the glint colour"];
  const order = await orderedHarvest(page, spot);
  if (order?.x === undefined || order.y === undefined)
    return ["a right click on glint sent no harvest order"];
  const cell = { x: order.x, y: order.y };
  if (!(await untilMinimapShows(page, cell, MINIMAP_GLINT_RGB)))
    return ["the minimap did not show the glint tile that was about to be mined"];
  await sendControl(page, { type: "control", action: "speed", value: MINING_SPEED });
  const seen = await untilTileEmpties(page, spot, first);
  if (seen.length < 2) return ["the glint amount under the pointer never changed while mined"];
  if (seen.at(-1) !== 0) return ["the mined tile never became sand"];
  return emptiedProblems(page, spot, cell);
}

async function dragFrom(page: Cdp, at: Point): Promise<void> {
  const held = { button: "left", buttons: 1, clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, ...held });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: at.x + DRAG_STEP,
    y: at.y + DRAG_STEP,
    ...held,
  });
  await sleep(HOVER_MS);
}

async function hiddenProblems(page: Cdp, centre: Point): Promise<string[]> {
  const problems: string[] = [];
  const [left, top, width, height] = await rect(page, "#ui .ui-side");
  if ((await hover(page, { x: left + width / 2, y: top + height / 2 })) !== null)
    problems.push("the tip showed over the HUD");
  const fog = (await scan(page, FOG_RGB)).spots.at(0);
  if (fog && (await hover(page, fog)) !== null) problems.push("the tip showed over fogged ground");
  await dragFrom(page, centre);
  if ((await readTip(page)) !== null)
    problems.push("the tip showed while a box select was being dragged");
  await click(page, FAR_CORNER, "left");
  return problems;
}

export async function glintTipProblems(page: Cdp): Promise<string[]> {
  const level = JSON.parse(readFileSync(LEVEL, "utf8")) as Level;
  const [width, height] = (await evaluate(page, `[innerWidth, innerHeight]`)) as number[];
  const centre = { x: width * 0.4, y: height * 0.45 };
  await sendControl(page, { type: "control", action: "resume" });
  await selectEveryOwnUnit(page, level, centre);
  const spot = await untilGlintShows(page, centre);
  const problems = spot ? await miningProblems(page, spot) : ["no glint came into sight to hover"];
  problems.push(...(await hiddenProblems(page, centre)));
  await sendControl(page, { type: "control", action: "speed", value: 1 });
  return problems;
}
