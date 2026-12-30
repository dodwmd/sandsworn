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
    node.scrollIntoView({ block: "nearest" });
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= 0 && box.bottom <= innerHeight && hit !== null && node.contains(hit);
  };
  side.scrollTop = 0;
  const status = [...hud.querySelectorAll("p:not([hidden]):not(.ui-hud-hint):not(.ui-hud-notice)")];
  const lastLine = status.at(-1);
  if (!lastLine || lastLine.getBoundingClientRect().bottom > innerHeight) {
    problems.push("the Battle status is not fully on screen at rest");
  }
  if (hud.getBoundingClientRect().bottom > panel.getBoundingClientRect().top + 1) {
    problems.push("the producer panel overlaps the Battle status");
  }
  const controls = [...panel.querySelectorAll(".ui-structure-units button, .ui-structure-queue button, .ui-structure-sell")];
  const hidden = controls.filter((node) => !visible(node));
  if (hidden.length > 0) problems.push(hidden.length + " of " + controls.length + " panel controls cannot be reached");
  const panelBox = panel.getBoundingClientRect();
  const wide = controls.filter((node) => node.getBoundingClientRect().right > panelBox.right);
  if (wide.length > 0) problems.push(wide.length + " panel controls spill out sideways");
  const clipped = [...panel.querySelectorAll(".ui-hud-entry-label")].filter((l) => l.scrollWidth > l.clientWidth);
  if (clipped.length > 0) problems.push(clipped.length + " queue labels are clipped");
  const small = [...panel.querySelectorAll(".ui-structure-queue button")].filter((b) => {
    const box = b.getBoundingClientRect();
    return box.width < 28 || box.height < 28;
  });
  if (small.length > 0) problems.push(small.length + " cancel buttons are too small to hit");
  side.scrollTop = 0;
  return problems;
})()`;

async function probeAt(page: Cdp, viewport: { width: number; height: number }): Promise<string[]> {
  await page.send("Emulation.setDeviceMetricsOverride", {
    ...viewport,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(RESIZE_MS);
  const found = ((await evaluate(page, PROBE)) as string[] | undefined) ?? ["no probe answer"];
  const label = `${String(viewport.width)}x${String(viewport.height)}`;
  const shot = process.env.SMOKE_PRODUCER_SCREENSHOT;
  if (shot) await saveScreenshot(page, `${shot}-${label}.png`);
  return found.map((problem) => `${label} with a full producer queue: ${problem}`);
}

export async function producerLayoutProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const viewport of VIEWPORTS) problems.push(...(await probeAt(page, viewport)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  await sleep(RESIZE_MS);
  return problems;
}
