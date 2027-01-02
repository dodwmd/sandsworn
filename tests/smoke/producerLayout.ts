import type { Cdp } from "./cdp.ts";
import { saveScreenshot } from "./failureShot.ts";
import { evaluate, sleep } from "./page.ts";
import { TOP_REGION_PROBE } from "./topRegion.ts";

const VIEWPORTS = [
  { width: 1280, height: 434 },
  { width: 1280, height: 450 },
  { width: 1280, height: 510 },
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
  const controls = [...panel.querySelectorAll(".ui-structure > button:not([hidden]), .ui-structure-units button, .ui-structure-queue button")];
  const headerButtons = [...panel.querySelectorAll(".ui-structure > button:not([hidden])")];
  const behindScroll = headerButtons.filter((node) => !visible(node));
  if (innerHeight < 520 && behindScroll.length > 0) {
    problems.push(behindScroll.length + " header buttons (Clear rally, Repair, Sell) need scrolling on a short screen");
  }
  const unreachable = controls.filter((node) => {
    node.scrollIntoView({ block: "nearest" });
    return !visible(node);
  });
  panel.querySelector(".ui-structure-scroll").scrollTop = 0;
  panel.scrollTop = 0;
  if (unreachable.length > 0) problems.push(unreachable.length + " panel controls cannot be reached by scrolling the panel");
  const slot = panel.closest(".ui-side-slot");
  const units = panel.querySelectorAll(".ui-structure-units button").length;
  if (Number(slot.style.getPropertyValue("--slot-units")) !== units) {
    problems.push("the slot was sized for " + slot.style.getPropertyValue("--slot-units") + " units, the panel lists " + units);
  }
  const queueRows = panel.querySelectorAll(".ui-structure-queue li").length;
  if (Number(slot.style.getPropertyValue("--slot-queue")) < queueRows) {
    problems.push("the slot was sized for fewer queue rows than the panel shows");
  }
  const panelBox = panel.getBoundingClientRect();
  const wide = controls.filter((node) => node.getBoundingClientRect().right > panelBox.right);
  if (wide.length > 0) problems.push(wide.length + " panel controls spill out sideways");
  const clipped = [...panel.querySelectorAll(".ui-hud-entry-label")].filter((l) => l.scrollWidth > l.clientWidth);
  if (clipped.length > 0) problems.push(clipped.length + " queue labels are clipped");
  problems.push(...${TOP_REGION_PROBE});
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

const REPAIR_LABELS = ["Repair: off", "Repair: on", "Repair: paused", "Repair: full health"];

const repairLabelProbe = (label: string): string => `(() => {
  const repair = document.querySelector("#ui .ui-structure-repair");
  const top = (selector) => Math.round(document.querySelector(selector).getBoundingClientRect().top);
  const was = repair.textContent;
  repair.textContent = ${JSON.stringify(label)};
  const result = [top("#ui .ui-structure-sell"), top("#ui .ui-structure-rally-clear"), Math.round(repair.getBoundingClientRect().height)];
  repair.textContent = was;
  return result;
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

async function repairLabelProblems(page: Cdp, full: Map<Viewport, number[]>): Promise<string[]> {
  const problems: string[] = [];
  for (const [viewport, was] of full) {
    await resizeTo(page, viewport);
    const rest = ((await evaluate(page, repairLabelProbe(REPAIR_LABELS[0]))) as number[]).at(2);
    for (const label of REPAIR_LABELS) {
      const now = (await evaluate(page, repairLabelProbe(label))) as number[];
      if (now.slice(0, 2).join() !== was.join() || now[2] !== rest) {
        problems.push(
          `${labelOf(viewport)}: the label "${label}" moved Sell and Clear rally to ${now.slice(0, 2).join(",")} (were ${was.join(",")}) or changed the button height from ${String(rest)} to ${String(now[2])}`,
        );
      }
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
  problems.push(...(await repairLabelProblems(page, full)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  await sleep(RESIZE_MS);
  return problems;
}
