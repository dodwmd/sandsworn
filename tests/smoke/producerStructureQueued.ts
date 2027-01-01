import type { Cdp } from "./cdp.ts";
import { waitFor } from "./commandWire.ts";
import { evaluate, sleep } from "./page.ts";
import { leftClick, type Point } from "./producerMouse.ts";

const VIEWPORTS = [
  { width: 1280, height: 434 },
  { width: 1280, height: 450 },
  { width: 1280, height: 510 },
];
const RESIZE_MS = 600;
const WAIT_MS = 6000;
const WHEEL_MS = 200;
const STRUCTURE = "Power Plant";

const QUEUE_STRUCTURE = `(() => {
  const list = document.querySelector('#ui section[aria-label="Structures"]');
  const item = [...(list?.querySelectorAll("button") ?? [])].find((b) => b.textContent.startsWith(${JSON.stringify(STRUCTURE)}));
  if (!item || item.disabled) return false;
  item.click();
  return true;
})()`;
const CANCEL_STRUCTURE = `(() => {
  const cancel = document.querySelector("#ui .ui-hud .ui-hud-cancel");
  if (!cancel) return false;
  cancel.click();
  return true;
})()`;
const STATE = `(() => {
  const controls = {
    clear: document.querySelector("#ui .ui-structure-rally-clear"),
    sell: document.querySelector("#ui .ui-structure-sell"),
    unit: document.querySelector("#ui .ui-structure-units button"),
  };
  const out = { tops: [], covered: [], queue: document.querySelectorAll("#ui .ui-structure-queue li").length, hudQueue: document.querySelectorAll("#ui .ui-hud-queue li").length };
  for (const [name, node] of Object.entries(controls)) {
    if (!node) { out.covered.push(name + " missing"); continue; }
    const box = node.getBoundingClientRect();
    out.tops.push(Math.round(box.top));
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (box.top < 0 || box.bottom > innerHeight || !hit || !node.contains(hit)) out.covered.push(name);
  }
  return out;
})()`;
const centreOf = (selector: string): string => `(() => {
  const node = document.querySelector(${JSON.stringify(selector)});
  if (!node) return null;
  const scroller = node.closest(".ui-structure-scroll");
  if (scroller) {
    scroller.scrollTop += node.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }
  const box = node.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;
const SCROLL_SLOT_TO_TOP = `(() => {
  const scroller = document.querySelector("#ui .ui-structure-scroll");
  if (scroller) scroller.scrollTop = 0;
})()`;

const COLUMN = `(() => {
  const side = document.querySelector("#ui .ui-side");
  const top = document.querySelector("#ui .ui-side-top");
  const slot = document.querySelector("#ui .ui-side-slot");
  const list = document.querySelector('#ui section[aria-label="Structures"]');
  if (!side || !list) return null;
  const box = list.getBoundingClientRect();
  return {
    overflow: side.scrollHeight - side.clientHeight,
    scrolled: side.scrollTop,
    regionsOverlap: Boolean(top && slot) && top.getBoundingClientRect().bottom > slot.getBoundingClientRect().top + 1,
    scrolledRegion: top ? top.scrollTop : 0,
    at: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  };
})()`;

interface ColumnState {
  overflow: number;
  scrolled: number;
  regionsOverlap: boolean;
  at: Point;
}

async function columnProblems(page: Cdp, name: string): Promise<string[]> {
  const before = (await evaluate(page, COLUMN)) as ColumnState | null;
  if (!before) return [`${name}: no side column`];
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    ...before.at,
    deltaX: 0,
    deltaY: 400,
  });
  await sleep(WHEEL_MS);
  const after = (await evaluate(page, COLUMN)) as ColumnState;
  return [
    ...(before.overflow > 1
      ? [`${name}: the side column overflows by ${String(before.overflow)} px`]
      : []),
    ...(before.regionsOverlap ? [`${name}: the list region runs under the panel slot`] : []),
    ...(after.scrolled > 0 ? [`${name}: a wheel over the list scrolled the column`] : []),
  ];
}

interface State {
  tops: number[];
  covered: string[];
  queue: number;
  hudQueue: number;
}

const read = async (page: Cdp): Promise<State> => (await evaluate(page, STATE)) as State;

async function click(page: Cdp, selector: string): Promise<boolean> {
  const at = (await evaluate(page, centreOf(selector))) as Point | null;
  if (!at) return false;
  await leftClick(page, at);
  await evaluate(page, SCROLL_SLOT_TO_TOP);
  return true;
}

async function measureProblems(page: Cdp, label: string, kept: number[]): Promise<string[]> {
  const state = await read(page);
  const problems = state.covered.map((name) => `${label}: ${name} is not under the pointer`);
  if (kept.length > 0 && state.tops.join() !== kept.join()) {
    problems.push(`${label}: controls moved from ${kept.join(",")} to ${state.tops.join(",")}`);
  }
  return problems;
}

async function oneViewport(page: Cdp, viewport: (typeof VIEWPORTS)[number]): Promise<string[]> {
  const name = `${String(viewport.width)}x${String(viewport.height)} with a structure queued`;
  await page.send("Emulation.setDeviceMetricsOverride", {
    ...viewport,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(RESIZE_MS);
  if ((await evaluate(page, QUEUE_STRUCTURE)) !== true)
    return [`${name}: no ${STRUCTURE} to queue`];
  await waitFor(async () => (await read(page)).hudQueue > 0, WAIT_MS);
  const start = await read(page);
  const problems = await measureProblems(page, `${name}, at rest`, []);
  problems.push(...(await columnProblems(page, name)));
  await click(page, ".ui-structure-units button");
  await waitFor(async () => (await read(page)).queue > 0, WAIT_MS);
  problems.push(...(await measureProblems(page, `${name}, unit queued`, start.tops)));
  await click(page, ".ui-structure-queue button");
  await waitFor(async () => (await read(page)).queue === 0, WAIT_MS);
  problems.push(...(await measureProblems(page, `${name}, unit cancelled`, start.tops)));
  await evaluate(page, CANCEL_STRUCTURE);
  await waitFor(async () => (await read(page)).hudQueue === 0, WAIT_MS);
  problems.push(...(await measureProblems(page, `${name}, structure queue emptied`, start.tops)));
  return problems;
}

export async function structureQueuedProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const viewport of VIEWPORTS) problems.push(...(await oneViewport(page, viewport)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  await sleep(RESIZE_MS);
  return problems;
}
