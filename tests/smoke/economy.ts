import { writeFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { readWorkerReport } from "./workerProbe.ts";

export const POC_GLINT_GAIN = 100;
export const MIN_COLOURS = 8;
const DEADLINE_MS = 90000;
const SIM_SPEED = 4;
const NORMAL_SPEED = 1;
const POLL_MS = 250;
const STALL_MS = 2000;
const WORKER_STOPPED = "the sim worker stopped sending snapshots, so no harvester could deliver";

const READ_GLINT = `document.querySelector("#ui .ui-hud-glint")?.textContent ?? null`;

export interface EconomyOptions {
  readonly screenshotPath?: string;
  readonly deadlineMs?: number;
}

export function parseGlint(text: unknown): number | undefined {
  if (typeof text !== "string") return undefined;
  const match = /^Glint (\d+)$/.exec(text);
  return match ? Number(match[1]) : undefined;
}

export function gainProblem(
  start: number | undefined,
  latest: number | undefined,
  elapsedMs: number,
): string[] {
  if (start === undefined || latest === undefined) return ["the HUD showed no readable glint"];
  if (latest - start >= POC_GLINT_GAIN) return [];
  return [
    `no harvester delivered: glint went from ${String(start)} to ${String(latest)} in ${String(Math.round(elapsedMs))} ms, expected a rise of at least ${String(POC_GLINT_GAIN)}`,
  ];
}

export function canvasProblem(colours: number | undefined): string[] {
  if (colours === undefined) return ["the battle canvas could not be read"];
  if (colours >= MIN_COLOURS) return [];
  return [
    `the battle canvas is blank: ${String(colours)} distinct colours, expected at least ${String(MIN_COLOURS)}`,
  ];
}

async function readGlint(page: Cdp): Promise<number | undefined> {
  return parseGlint(await evaluate(page, READ_GLINT));
}

interface Wait {
  readonly latest: number | undefined;
  readonly elapsedMs: number;
}

async function waitForGain(
  page: Cdp,
  start: number | undefined,
  deadlineMs: number,
): Promise<Wait> {
  const began = performance.now();
  let latest = start;
  while (start !== undefined && performance.now() - began < deadlineMs) {
    latest = await readGlint(page);
    if (latest !== undefined && latest - start >= POC_GLINT_GAIN) break;
    await sleep(POLL_MS);
  }
  return { latest, elapsedMs: performance.now() - began };
}

async function countColours(
  scope: { document: Document },
  png: string,
): Promise<number | undefined> {
  const canvas = scope.document.querySelector("#game");
  if (!canvas) return undefined;
  const box = canvas.getBoundingClientRect();
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const surface = new OffscreenCanvas(box.width, box.height);
  const context = surface.getContext("2d");
  if (!context) return undefined;
  context.drawImage(bitmap, box.left, box.top, box.width, box.height, 0, 0, box.width, box.height);
  const pixels = context.getImageData(0, 0, box.width, box.height).data;
  const seen = new Set<number>();
  for (let at = 0; at < pixels.length; at += 4) {
    seen.add(((pixels[at] >> 4) << 8) | ((pixels[at + 1] >> 4) << 4) | (pixels[at + 2] >> 4));
  }
  return seen.size;
}

async function capture(page: Cdp): Promise<string> {
  return String((await page.send("Page.captureScreenshot", { format: "png" })).data);
}

const setUiVisibility = (page: Cdp, value: "hidden" | ""): Promise<unknown> =>
  evaluate(page, `document.getElementById("ui").style.visibility = ${JSON.stringify(value)}`);

async function canvasColours(page: Cdp): Promise<number | undefined> {
  await setUiVisibility(page, "hidden");
  const png = await capture(page);
  await setUiVisibility(page, "");
  const call = `(${countColours.toString()})(window, ${JSON.stringify(png)})`;
  const value = await evaluate(page, call, true);
  return typeof value === "number" ? value : undefined;
}

async function workerStopped(page: Cdp): Promise<boolean> {
  const report = await readWorkerReport(page);
  const last = report?.snapshots.at(-1);
  return report !== undefined && last !== undefined && last.at < report.now - STALL_MS;
}

async function deliveryProblems(
  page: Cdp,
  wait: Wait,
  start: number | undefined,
): Promise<string[]> {
  const problems = gainProblem(start, wait.latest, wait.elapsedMs);
  if (problems.length > 0 && (await workerStopped(page))) return [WORKER_STOPPED];
  return problems;
}

export async function economyProblems(page: Cdp, options: EconomyOptions = {}): Promise<string[]> {
  const start = await readGlint(page);
  await sendControl(page, { type: "control", action: "speed", value: SIM_SPEED });
  const wait = await waitForGain(page, start, options.deadlineMs ?? DEADLINE_MS);
  await sendControl(page, { type: "control", action: "speed", value: NORMAL_SPEED });
  const shot = await capture(page);
  if (options.screenshotPath) writeFileSync(options.screenshotPath, Buffer.from(shot, "base64"));
  return [
    ...(await deliveryProblems(page, wait, start)),
    ...canvasProblem(await canvasColours(page)),
  ];
}
