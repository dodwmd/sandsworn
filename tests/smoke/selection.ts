import { writeFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";

const FROM = { x: 40, y: 60 };
const TO = { x: 1000, y: 560 };
const EMPTY_GROUND = { x: 1000, y: 580 };
const RING_RGB = [122, 212, 138];
const GLINT_RGB = [223, 128, 32];
const COLOUR_TOLERANCE = 10;
const MIN_RING_PIXELS = 20;
const POLL_MS = 250;
const ORDER_WAIT_MS = 3000;
const MINING_WAIT_MS = 30000;
const TO_GLINT = 1;
const MINING = 2;
const PANEL = `document.querySelector("#ui .ui-selection")`;
const READ_PANEL = `(() => { const p = ${PANEL}; return p && !p.hidden ? p.textContent : null; })()`;
const RECORD_COMMANDS = `(() => {
  window.__sentCommands = [];
  const worker = (window.__simWorkers ?? [])[0];
  const post = worker.postMessage.bind(worker);
  window.__rows = new Map();
  window.__seen = {};
  window.__tracking = false;
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    if (window.__tracking) {
      data.entities.id.forEach((id, row) => {
        (window.__seen[id] ??= []).push(data.entities.state[row]);
      });
    }
    window.__rows = new Map(Array.from(data.entities.id, (id, row) => [id, {
      order: data.entities.order[row], state: data.entities.state[row], cargo: data.entities.cargo[row],
    }]));
  });
  worker.postMessage = (message, ...rest) => {
    if (message && message.type === "commands") window.__sentCommands.push(...message.cmds);
    return post(message, ...rest);
  };
})()`;
const READ_COMMANDS = `window.__sentCommands ?? []`;
const READ_ROWS = `Object.fromEntries(window.__rows ?? [])`;
const WRITE_MARK = `(() => { window.__marked = Object.fromEntries(window.__rows ?? []); window.__seen = {}; window.__tracking = true; })()`;
const READ_SEEN = `window.__seen ?? {}`;
const READ_MARK = `window.__marked ?? {}`;

const HELD: Record<string, number> = { left: 1, right: 2 };

interface Point {
  x: number;
  y: number;
}

interface Scan {
  count: number;
  spot: Point | null;
}

async function scanScreen(
  scope: { document: Document },
  png: string,
  want: { rgb: number[]; tolerance: number },
  limit: { width: number; height: number },
): Promise<Scan> {
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const surface = new OffscreenCanvas(limit.width, limit.height);
  const context = surface.getContext("2d");
  if (!context) return { count: 0, spot: null };
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, limit.width, limit.height);
  const matches = (x: number, y: number): boolean => {
    const at = (y * limit.width + x) * 4;
    return [0, 1, 2].every((c) => Math.abs(data[at + c] - want.rgb[c]) <= want.tolerance);
  };
  const solid = (x: number, y: number): boolean => {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) if (!matches(x + dx, y + dy)) return false;
    return true;
  };
  let count = 0;
  let spot: { x: number; y: number } | null = null;
  for (let y = 2; y < limit.height - 2; y++) {
    for (let x = 2; x < limit.width - 2; x++) {
      if (!matches(x, y)) continue;
      count++;
      if (!spot && solid(x, y)) spot = { x, y };
    }
  }
  return { count, spot };
}

async function scan(page: Cdp, target: number[]): Promise<Scan> {
  await evaluate(page, `document.getElementById("ui").style.visibility = "hidden"`);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  await evaluate(page, `document.getElementById("ui").style.visibility = ""`);
  const limit = { width: TO.x, height: EMPTY_GROUND.y };
  const call = `(${scanScreen.toString()})(window, ${JSON.stringify(String(shot.data))}, ${JSON.stringify({ rgb: target, tolerance: COLOUR_TOLERANCE })}, ${JSON.stringify(limit)})`;
  const value = await evaluate(page, call, true);
  return (value as Scan | undefined) ?? { count: 0, spot: null };
}

async function mouse(page: Cdp, type: string, at: Point, button: string): Promise<void> {
  await page.send("Input.dispatchMouseEvent", {
    type,
    ...at,
    button,
    buttons: type === "mouseReleased" ? 0 : HELD[button],
    clickCount: 1,
  });
}

async function click(page: Cdp, at: Point, button: string): Promise<void> {
  await mouse(page, "mousePressed", at, button);
  await mouse(page, "mouseReleased", at, button);
}

async function dragBox(page: Cdp): Promise<void> {
  await mouse(page, "mousePressed", FROM, "left");
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    ...TO,
    button: "left",
    buttons: 1,
  });
  await mouse(page, "mouseReleased", TO, "left");
  await sleep(POLL_MS);
}

async function readText(page: Cdp, expression: string): Promise<string | null> {
  const value = await evaluate(page, expression);
  return typeof value === "string" ? value : null;
}

interface Row {
  order: number;
  state: number;
  cargo: number;
}

type Rows = Record<string, Row | undefined>;
type Sent = { type: string; unitIds?: number[] }[];

async function rows(page: Cdp, expression: string): Promise<Rows> {
  return ((await evaluate(page, expression)) as Rows | undefined) ?? {};
}

async function sent(page: Cdp): Promise<Sent> {
  return ((await evaluate(page, READ_COMMANDS)) as Sent | undefined) ?? [];
}

async function waitFor(check: () => Promise<boolean>, limitMs: number): Promise<boolean> {
  for (let waited = 0; waited < limitMs; waited += POLL_MS) {
    if (await check()) return true;
    await sleep(POLL_MS);
  }
  return false;
}

async function someoneMining(page: Cdp): Promise<boolean> {
  const now = await rows(page, READ_ROWS);
  return Object.values(now).some((row) => row?.state === MINING && row.cargo > 0);
}

const hasHarvest = async (page: Cdp): Promise<boolean> =>
  (await sent(page)).some((command) => command.type === "harvest");

async function orderedMinerLeavesTheSeam(page: Cdp): Promise<string[]> {
  await waitFor(() => hasHarvest(page), ORDER_WAIT_MS);
  const harvest = (await sent(page)).find((command) => command.type === "harvest");
  if (!harvest?.unitIds?.length) return ["a real right click on glint sent no harvest order"];
  const marked = await rows(page, READ_MARK);
  const miners = harvest.unitIds.map(String).filter((id) => marked[id]?.state === MINING);
  if (miners.length === 0) return ["no ordered harvester was mining when the order was sent"];
  const left = await waitFor(async () => {
    const seen = (await evaluate(page, READ_SEEN)) as Record<string, number[] | undefined>;
    return miners.some((id) => seen[id]?.includes(TO_GLINT) === true);
  }, ORDER_WAIT_MS);
  return left ? [] : ["a mining harvester given a harvest order never turned to walk to the glint"];
}

async function harvestOrderProblems(page: Cdp): Promise<string[]> {
  const glint = await scan(page, GLINT_RGB);
  if (!glint.spot) return ["no glint tile was visible to right-click"];
  await evaluate(page, RECORD_COMMANDS);
  if (!(await waitFor(() => someoneMining(page), MINING_WAIT_MS)))
    return ["no harvester started mining, so the order could not be checked"];
  await evaluate(page, WRITE_MARK);
  await click(page, glint.spot, "right");
  return orderedMinerLeavesTheSeam(page);
}

async function saveShot(page: Cdp, path: string | undefined): Promise<void> {
  if (!path) return;
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path, Buffer.from(String(shot.data), "base64"));
}

async function selectionShown(page: Cdp): Promise<string[]> {
  await click(page, EMPTY_GROUND, "left");
  await sleep(POLL_MS);
  const before = await scan(page, RING_RGB);
  await dragBox(page);
  const after = await scan(page, RING_RGB);
  const panel = await readText(page, READ_PANEL);
  await saveShot(page, process.env.SMOKE_SELECTION_SCREENSHOT);
  const problems: string[] = [];
  if (before.count >= MIN_RING_PIXELS)
    problems.push("selection rings were drawn with nothing selected");
  if (after.count < MIN_RING_PIXELS) problems.push("a real box select drew no selection rings");
  if (!panel || !/selected|Health/.test(panel))
    problems.push(`the selection panel read "${String(panel)}" after a box select`);
  return problems;
}

export async function selectionProblems(page: Cdp): Promise<string[]> {
  await sendControl(page, { type: "control", action: "resume" });
  const problems = await selectionShown(page);
  problems.push(...(await harvestOrderProblems(page)));
  return problems;
}
