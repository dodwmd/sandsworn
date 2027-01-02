import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";

const VIEWPORTS = [
  { width: 520, height: 577 },
  { width: 800, height: 600 },
  { width: 1280, height: 720 },
];
const SETTLE_MS = 200;
const SAMPLE_TOAST = "Power Plant construction complete";

const MEASURE_OBJECTIVE = `(() => {
  const box = document.querySelector(".ui-objective-box");
  const side = document.querySelector(".ui-side");
  const toast = document.querySelector(".ui-toast");
  if (!box || !side || !toast) return null;
  const wasHidden = toast.hidden;
  const wasText = toast.textContent;
  toast.hidden = false;
  toast.textContent = ${JSON.stringify(SAMPLE_TOAST)};
  const meets = (a, b) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const rect = box.getBoundingClientRect();
  const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const result = {
    text: box.textContent,
    blocksPointer: hit !== null && box.contains(hit),
    overlapsSide: meets(rect, side.getBoundingClientRect()),
    overlapsToast: meets(rect, toast.getBoundingClientRect()),
  };
  toast.hidden = wasHidden;
  toast.textContent = wasText;
  return result;
})()`;

interface Measure {
  text: string;
  blocksPointer: boolean;
  overlapsSide: boolean;
  overlapsToast: boolean;
}

function problemsOf(label: string, measure: Measure | null): string[] {
  if (!measure) return [`${label}: the objective box, side column or toast is missing`];
  const problems: string[] = [];
  if (!measure.text.includes(":")) problems.push(`${label}: objective box reads "${measure.text}"`);
  if (measure.blocksPointer) problems.push(`${label}: the objective box takes pointer hits`);
  if (measure.overlapsSide) problems.push(`${label}: the objective box covers the side column`);
  if (measure.overlapsToast) problems.push(`${label}: the objective box covers the toast`);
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
  const found = (await evaluate(page, MEASURE_OBJECTIVE)) as Measure | null;
  return problemsOf(`${String(width)}x${String(height)}`, found);
}

export async function objectiveLayoutProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height } of VIEWPORTS) problems.push(...(await measure(page, width, height)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  return problems;
}
