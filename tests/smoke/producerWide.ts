import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";

const UNITS = 5;
const RESIZE_MS = 600;
const CASES = [
  { width: 1280, height: 434, minUnits: 0, minCancels: 0 },
  { width: 1280, height: 577, minUnits: 2, minCancels: 0 },
  { width: 1280, height: 720, minUnits: UNITS, minCancels: 1 },
];

const WIDE_PANEL = `(() => {
  const slot = document.querySelector("#ui .ui-side-slot");
  const menu = document.querySelector("#ui .ui-structure-units .ui-production");
  const queue = document.querySelector("#ui .ui-structure-queue");
  const first = menu && menu.querySelector("button");
  if (!slot || !menu || !queue || !first) return null;
  const was = { units: slot.style.getPropertyValue("--slot-units"), queue: slot.style.getPropertyValue("--slot-queue"), hidden: queue.hidden };
  const added = [];
  for (let n = menu.querySelectorAll("button").length; n < ${String(UNITS)}; n++) {
    const copy = first.cloneNode(true);
    menu.append(copy);
    added.push(copy);
  }
  const row = document.createElement("li");
  row.className = "ui-hud-entry";
  const label = document.createElement("span");
  label.className = "ui-hud-entry-label";
  label.textContent = "Rifle Squad 14%";
  const cancel = document.createElement("button");
  cancel.className = "ui-hud-cancel";
  cancel.textContent = "x";
  row.append(label, cancel);
  queue.append(row);
  added.push(row);
  queue.hidden = false;
  slot.style.setProperty("--slot-units", "${String(UNITS)}");
  const underPointer = (node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= 0 && box.bottom <= innerHeight && hit !== null && node.contains(hit);
  };
  const units = [...menu.querySelectorAll("button")].filter(underPointer).length;
  const cancels = underPointer(cancel) ? 1 : 0;
  const reachable = [...menu.querySelectorAll("button"), cancel].filter((node) => {
    node.scrollIntoView({ block: "nearest" });
    return underPointer(node);
  }).length;
  const total = menu.querySelectorAll("button").length + 1;
  const panel = slot.querySelector(".ui-structure");
  if (panel) panel.scrollTop = 0;
  added.forEach((node) => node.remove());
  slot.style.setProperty("--slot-units", was.units);
  slot.style.setProperty("--slot-queue", was.queue);
  queue.hidden = was.hidden;
  return { units, cancels, unreachable: total - reachable };
})()`;

interface Counts {
  units: number;
  cancels: number;
  unreachable: number;
}

export async function widePanelProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height, minUnits, minCancels } of CASES) {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(RESIZE_MS);
    const counts = (await evaluate(page, WIDE_PANEL)) as Counts | null;
    const label = `${String(width)}x${String(height)}`;
    if (!counts) problems.push(`${label}: no unit list to widen`);
    else if (counts.unreachable > 0) {
      problems.push(
        `${label}: ${String(counts.unreachable)} controls of a ${String(UNITS)}-unit panel cannot be reached by scrolling the panel`,
      );
    } else if (counts.units < minUnits || counts.cancels < minCancels) {
      problems.push(
        `${label}: a ${String(UNITS)}-unit panel with one queued unit had ${String(counts.units)} unit buttons and ${String(counts.cancels)} cancel buttons under the pointer without scrolling, wanted at least ${String(minUnits)} and ${String(minCancels)}`,
      );
    }
  }
  await page.send("Emulation.clearDeviceMetricsOverride");
  await sleep(RESIZE_MS);
  return problems;
}
