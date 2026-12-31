import type { Cdp } from "./cdp.ts";
import { recordWire, sentCommands } from "./commandWire.ts";
import { saveScreenshot } from "./failureShot.ts";
import { evaluate, sleep } from "./page.ts";
import type { Point } from "./screenScan.ts";

const SOLD = "Power Plant";
const SWEEP = { x: [480, 860], y: [220, 380], step: 14 };
const FULL_HD = { width: 1920, height: 1080 };
const GRID = { x: [600, 760], y: [380, 460], step: 12 };
const SETTLE_MS = 60;
const RESIZE_MS = 3000;
const POLL_MS = 100;
const WAIT_MS = 5000;
const DELETE_KEY = { code: "Delete", key: "Delete", windowsVirtualKeyCode: 46 };

const READ_STRUCTURE = `(() => {
  const panel = document.querySelector("#ui .ui-structure");
  if (!panel || panel.hidden) return null;
  const sell = panel.querySelector(".ui-structure-sell");
  return { text: panel.textContent, sell: sell ? sell.textContent : "" };
})()`;
const RECORD_SALES = `(() => {
  if (window.__sales) return;
  window.__sales = [];
  const worker = (window.__simWorkers ?? [])[0];
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    for (const sold of data.events) if (sold.type === "structureSold") window.__sales.push(sold);
  });
})()`;
const SELL_BUTTON_CENTRE = `(() => {
  const box = document.querySelector("#ui .ui-structure-sell").getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;

interface StructurePanel {
  text: string;
  sell: string;
}

const readPanel = async (page: Cdp): Promise<StructurePanel | null> =>
  ((await evaluate(page, READ_STRUCTURE)) as StructurePanel | null | undefined) ?? null;

const readSales = async (page: Cdp): Promise<{ refund: number }[]> =>
  ((await evaluate(page, "window.__sales")) as { refund: number }[] | undefined) ?? [];

async function leftClick(page: Cdp, at: Point): Promise<void> {
  const base = { ...at, button: "left", clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...base, buttons: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...base, buttons: 0 });
  await sleep(SETTLE_MS);
}

function sweepPoints(): Point[] {
  const points: Point[] = [];
  for (let y = SWEEP.y[0]; y <= SWEEP.y[1]; y += SWEEP.step) {
    for (let x = SWEEP.x[0]; x <= SWEEP.x[1]; x += SWEEP.step) points.push({ x, y });
  }
  return points;
}

async function selectPlant(page: Cdp): Promise<Point | undefined> {
  for (const at of sweepPoints()) {
    await leftClick(page, at);
    if ((await readPanel(page))?.text.includes(SOLD) === true) return at;
  }
  return undefined;
}

async function waitUntil(check: () => Promise<boolean>): Promise<boolean> {
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    if (await check()) return true;
    await sleep(POLL_MS);
  }
  return false;
}

const panelGone = async (page: Cdp): Promise<boolean> => (await readPanel(page)) === null;

async function pressSellButton(page: Cdp): Promise<string[]> {
  const at = (await evaluate(page, SELL_BUTTON_CENTRE)) as Point;
  const before = (await sentCommands(page)).length;
  await leftClick(page, at);
  await waitUntil(() => panelGone(page));
  await leftClick(page, at);
  const extra = (await sentCommands(page)).slice(before).filter((c) => c.type !== "sell");
  return extra.length === 0
    ? []
    : [`a second click at the Sell button's place sent ${extra.map((c) => c.type).join(",")}`];
}

async function pressDelete(page: Cdp): Promise<void> {
  for (let presses = 0; presses < 2; presses++) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...DELETE_KEY });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...DELETE_KEY });
  }
}

interface Sale {
  at: Point;
  salesBefore: number;
  refund: number;
}

async function startSale(page: Cdp, label: string): Promise<Sale | string> {
  const at = await selectPlant(page);
  const shown = await readPanel(page);
  if (!at || !shown) return `no click found a ${SOLD} to sell with ${label}`;
  const shot = process.env.SMOKE_SELL_SCREENSHOT;
  if (shot) await saveScreenshot(page, shot);
  const refund = Number(/\+(\d+) glint/.exec(shown.sell)?.[1]);
  return { at, salesBefore: (await readSales(page)).length, refund };
}

async function finishSale(page: Cdp, sale: Sale, label: string): Promise<string[]> {
  const problems: string[] = [];
  if (!(await waitUntil(() => panelGone(page)))) problems.push(`${label}: the panel stayed open`);
  const sold = await waitUntil(async () => (await readSales(page)).length > sale.salesBefore);
  const refunds = (await readSales(page)).slice(sale.salesBefore).map((event) => event.refund);
  if (!sold) problems.push(`${label}: no structureSold event arrived`);
  else if (refunds.length !== 1 || refunds[0] !== sale.refund) {
    problems.push(
      `${label}: the sale credited ${refunds.join(",")}, the panel showed ${String(sale.refund)}`,
    );
  }
  await leftClick(page, sale.at);
  if ((await readPanel(page))?.text.includes(SOLD) === true) {
    problems.push(`${label}: the sold ${SOLD} could still be selected`);
  }
  return problems;
}

async function sellWith(page: Cdp, label: string, press: () => Promise<void>): Promise<string[]> {
  const sale = await startSale(page, label);
  if (typeof sale === "string") return [sale];
  const sent = (await sentCommands(page)).length;
  await press();
  const problems = await finishSale(page, sale, label);
  const sells = (await sentCommands(page)).slice(sent).filter((c) => c.type === "sell");
  if (sells.length !== 1)
    problems.push(`${label}: ${String(sells.length)} sell commands were sent`);
  return problems;
}

async function gridClicksSelectingPlant(page: Cdp): Promise<number> {
  let found = 0;
  for (let y = GRID.y[0]; y <= GRID.y[1]; y += GRID.step) {
    for (let x = GRID.x[0]; x <= GRID.x[1]; x += GRID.step) {
      await leftClick(page, { x, y });
      if ((await readPanel(page))?.text.includes(SOLD) === true) found++;
    }
  }
  return found;
}

async function gridProblems(page: Cdp): Promise<string[]> {
  await page.send("Emulation.setDeviceMetricsOverride", {
    ...FULL_HD,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(RESIZE_MS);
  const found = await gridClicksSelectingPlant(page);
  await page.send("Emulation.clearDeviceMetricsOverride");
  await sleep(RESIZE_MS);
  return found > 0
    ? []
    : [`no click of a ${String(GRID.step)} px grid at 1920x1080 selected a ${SOLD}`];
}

export async function sellProblems(page: Cdp): Promise<string[]> {
  await recordWire(page);
  await evaluate(page, RECORD_SALES);
  const problems = await gridProblems(page);
  const secondClick: string[] = [];
  problems.push(
    ...(await sellWith(page, "the Sell button", async () => {
      secondClick.push(...(await pressSellButton(page)));
    })),
    ...secondClick,
  );
  problems.push(...(await sellWith(page, "the Delete key", () => pressDelete(page))));
  return problems;
}
