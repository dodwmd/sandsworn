import type { Cdp } from "./cdp.ts";
import { evaluate } from "./page.ts";
import { BARRACKS } from "./producerBuild.ts";
import { leftClick, shiftClick, sweepAround, type Point } from "./producerMouse.ts";

export const UNIT_BUTTONS = "#ui .ui-structure-units button";
export const CANCEL_BUTTONS = "#ui .ui-structure-queue button";
export const SELL_BUTTON = "#ui .ui-structure-sell";

const NEAR_PLACED = { halfWidth: 240, halfHeight: 200, step: 12 };
const SWEEP = { x: [430, 860], y: [220, 420], step: 14 };

export interface PanelState {
  name: string;
  unitsShown: boolean;
  units: { text: string; disabled: boolean }[];
  queue: string[];
}

const READ_PANEL = `(() => {
  const panel = document.querySelector("#ui .ui-structure");
  if (!panel || panel.hidden) return null;
  const all = (selector) => [...panel.querySelectorAll(selector)];
  const units = panel.querySelector(".ui-structure-units");
  return {
    name: panel.querySelector(".ui-selection-line")?.textContent ?? "",
    unitsShown: units !== null && !units.hidden,
    units: all(".ui-structure-units button").map((b) => ({ text: b.textContent, disabled: b.disabled })),
    queue: all(".ui-structure-queue li").map((li) => li.firstChild.textContent),
  };
})()`;

const centreOf = (selector: string, index: number): string => `(() => {
  const node = document.querySelectorAll(${JSON.stringify(selector)})[${String(index)}];
  if (!node) return null;
  node.scrollIntoView({ block: "nearest" });
  const box = node.getBoundingClientRect();
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const hit = document.elementFromPoint(at.x, at.y);
  return hit !== null && node.contains(hit) ? at : null;
})()`;

export const RESET_SCROLL = `(() => {
  const panel = document.querySelector("#ui .ui-structure");
  const scroller = document.querySelector("#ui .ui-structure-scroll");
  if (panel) panel.scrollTop = 0;
  if (scroller) scroller.scrollTop = 0;
})()`;

export const readPanel = async (page: Cdp): Promise<PanelState | null> =>
  ((await evaluate(page, READ_PANEL)) as PanelState | null | undefined) ?? null;

export async function pointOf(
  page: Cdp,
  selector: string,
  index: number,
): Promise<Point | undefined> {
  const at = (await evaluate(page, centreOf(selector, index))) as Point | null | undefined;
  return at ?? undefined;
}

/** Clicks only a control the pointer really reaches after scrolling the panel; false otherwise. */
export async function clickButton(
  page: Cdp,
  selector: string,
  index: number,
  shift = false,
): Promise<boolean> {
  const at = await pointOf(page, selector, index);
  if (!at) return false;
  await (shift ? shiftClick(page, at) : leftClick(page, at));
  await evaluate(page, RESET_SCROLL);
  return true;
}

export async function selectBarracks(page: Cdp, placedAt: Point): Promise<boolean> {
  for (const at of sweepAround(placedAt, NEAR_PLACED)) {
    await leftClick(page, at);
    if ((await readPanel(page))?.name === BARRACKS) return true;
  }
  return false;
}

export async function selectOtherStructure(page: Cdp): Promise<PanelState | undefined> {
  for (let y = SWEEP.y[0]; y <= SWEEP.y[1]; y += SWEEP.step) {
    for (let x = SWEEP.x[0]; x <= SWEEP.x[1]; x += SWEEP.step) {
      await leftClick(page, { x, y });
      const panel = await readPanel(page);
      if (panel && panel.name !== BARRACKS) return panel;
    }
  }
  return undefined;
}
