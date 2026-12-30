import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";

const VIEWPORTS = [
  { width: 1280, height: 577 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];
const MIN_KEYS_WIDTH_PX = 100;
const SETTLE_MS = 200;

const MEASURE_HELP = `(() => {
  const dialog = document.querySelector('#ui [role="dialog"]');
  if (!dialog || dialog.hidden) return null;
  const cells = [...dialog.querySelectorAll(".ui-help-keys, .ui-help-action")];
  return cells.map((cell) => ({
    text: cell.textContent,
    keys: cell.classList.contains("ui-help-keys"),
    width: cell.getBoundingClientRect().width,
    clipped: cell.scrollWidth > cell.clientWidth,
  }));
})()`;

interface Cell {
  text: string;
  keys: boolean;
  width: number;
  clipped: boolean;
}

function cellProblems(label: string, cells: readonly Cell[]): string[] {
  const problems: string[] = [];
  for (const cell of cells) {
    if (cell.clipped) problems.push(`${label}: help text is clipped: "${cell.text}"`);
    if (cell.keys && cell.width < MIN_KEYS_WIDTH_PX) {
      problems.push(`${label}: help keys cell is ${String(cell.width)} px wide: "${cell.text}"`);
    }
  }
  return problems;
}

async function measure(page: Cdp, width: number, height: number): Promise<string[]> {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(SETTLE_MS);
  const cells = (await evaluate(page, MEASURE_HELP)) as Cell[] | null;
  const label = `${String(width)}x${String(height)}`;
  return cells ? cellProblems(label, cells) : [`${label}: the how-to-play overlay is not open`];
}

export async function helpLayoutProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height } of VIEWPORTS) problems.push(...(await measure(page, width, height)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  return problems;
}
