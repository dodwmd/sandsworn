import type { Cdp } from "./cdp.ts";
import { saveScreenshot } from "./failureShot.ts";
import { evaluate, sleep } from "./page.ts";

const VIEWPORTS = [
  { width: 1280, height: 434 },
  { width: 1280, height: 577 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];
const RESIZE_MS = 600;

const PROBE = `(() => {
  const side = document.querySelector("#ui .ui-side");
  const hud = document.querySelector("#ui .ui-hud");
  const panel = document.querySelector("#ui .ui-structure");
  if (!side || !hud || !panel || panel.hidden) return ["no producer panel is open"];
  const problems = [];
  const visible = (node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= 0 && box.bottom <= innerHeight && hit !== null && node.contains(hit);
  };
  const status = [...hud.querySelectorAll("p:not([hidden]):not(.ui-hud-hint):not(.ui-hud-notice)")];
  const lastLine = status.at(-1);
  if (!lastLine || lastLine.getBoundingClientRect().bottom > innerHeight) {
    problems.push("the Battle status is not fully on screen at rest");
  }
  if (hud.getBoundingClientRect().bottom > panel.getBoundingClientRect().top + 1) {
    problems.push("the producer panel overlaps the Battle status");
  }
  const scroller = panel.querySelector(".ui-structure-scroll");
  const header = [...panel.querySelectorAll(".ui-structure > button")].filter((node) => !node.hidden);
  const listed = [...panel.querySelectorAll(".ui-structure-units button, .ui-structure-queue button")];
  const inSlot = (node) => {
    scroller.scrollTop += node.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    return visible(node);
  };
  const hidden = [...header.filter((node) => !visible(node)), ...listed.filter((node) => !inSlot(node))];
  scroller.scrollTop = 0;
  if (hidden.length > 0) problems.push(hidden.length + " panel controls are not under the pointer without scrolling the column");
  const controls = [...panel.querySelectorAll(".ui-structure-units button, .ui-structure-queue button, .ui-structure-sell")];
  const panelBox = panel.getBoundingClientRect();
  const wide = controls.filter((node) => node.getBoundingClientRect().right > panelBox.right);
  if (wide.length > 0) problems.push(wide.length + " panel controls spill out sideways");
  const clipped = [...panel.querySelectorAll(".ui-hud-entry-label")].filter((l) => l.scrollWidth > l.clientWidth);
  if (clipped.length > 0) problems.push(clipped.length + " queue labels are clipped");
  const listItems = [...document.querySelectorAll("#ui .ui-structures .ui-production-item")];
  const unreachable = listItems.filter((node) => {
    node.scrollIntoView({ block: "nearest" });
    return !visible(node);
  });
  if (unreachable.length > 0) problems.push(unreachable.length + " Structures list items cannot be scrolled into reach");
  listItems.forEach((node) => {
    node.closest(".ui-structures").scrollTop = 0;
    node.closest(".ui-side-top").scrollTop = 0;
  });
  const small = [...panel.querySelectorAll(".ui-structure-queue button")].filter((b) => {
    const box = b.getBoundingClientRect();
    return box.width < 28 || box.height < 28;
  });
  if (small.length > 0) problems.push(small.length + " cancel buttons are too small to hit");
  return problems;
})()`;

const ANCHORS = `(() => {
  const top = (selector) => Math.round(document.querySelector(selector).getBoundingClientRect().top);
  return [top("#ui .ui-structure-sell"), top("#ui .ui-structure-rally-clear")];
})()`;

interface Viewport {
  width: number;
  height: number;
}
const labelOf = (viewport: Viewport): string =>
  `${String(viewport.width)}x${String(viewport.height)}`;

async function resizeTo(page: Cdp, viewport: Viewport): Promise<void> {
  await page.send("Emulation.setDeviceMetricsOverride", {
    ...viewport,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(RESIZE_MS);
}

const anchorsOf = async (page: Cdp): Promise<number[]> =>
  ((await evaluate(page, ANCHORS)) as number[] | undefined) ?? [];

async function probeAt(
  page: Cdp,
  viewport: Viewport,
): Promise<{ problems: string[]; anchors: number[] }> {
  await resizeTo(page, viewport);
  const found = ((await evaluate(page, PROBE)) as string[] | undefined) ?? ["no probe answer"];
  const shot = process.env.SMOKE_PRODUCER_SCREENSHOT;
  if (shot) await saveScreenshot(page, `${shot}-${labelOf(viewport)}.png`);
  const problems = found.map(
    (problem) => `${labelOf(viewport)} with a full producer queue: ${problem}`,
  );
  return { problems, anchors: await anchorsOf(page) };
}

async function anchorProblems(page: Cdp, full: Map<Viewport, number[]>): Promise<string[]> {
  const problems: string[] = [];
  for (const [viewport, was] of full) {
    await resizeTo(page, viewport);
    const now = await anchorsOf(page);
    if (now.join() !== was.join()) {
      problems.push(
        `${labelOf(viewport)}: Sell and Clear rally moved from ${was.join(",")} to ${now.join(",")} when the queue emptied`,
      );
    }
  }
  return problems;
}

export async function producerLayoutProblems(
  page: Cdp,
  emptyTheQueue: () => Promise<void>,
): Promise<string[]> {
  const problems: string[] = [];
  const full = new Map<Viewport, number[]>();
  for (const viewport of VIEWPORTS) {
    const result = await probeAt(page, viewport);
    problems.push(...result.problems);
    full.set(viewport, result.anchors);
  }
  await emptyTheQueue();
  problems.push(...(await anchorProblems(page, full)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  await sleep(RESIZE_MS);
  return problems;
}
