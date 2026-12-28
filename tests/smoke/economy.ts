import { writeFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";

export const POC_GLINT_GAIN = 100;
export const MIN_COLOURS = 8;
const DEADLINE_MS = 90000;
const SIM_SPEED = 4;
const NORMAL_SPEED = 1;
const POLL_MS = 250;

const READ_GLINT = `document.querySelector("#ui .ui-hud-glint")?.textContent ?? null`;

export interface EconomyOptions {
  readonly screenshotPath?: string;
  readonly deadlineMs?: number;
}

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

export function parseGlint(text: unknown): number | undefined {
  if (typeof text !== "string") return undefined;
  const match = /^Glint (\d+)$/.exec(text);
  return match ? Number(match[1]) : undefined;
}

export function gainProblem(
  start: number | undefined,
  latest: number | undefined,
  deadlineMs: number,
): string[] {
  if (start === undefined || latest === undefined) return ["the HUD showed no readable glint"];
  const gain = latest - start;
  if (gain >= POC_GLINT_GAIN) return [];
  return [
    `no harvester delivered: glint went from ${String(start)} to ${String(latest)} in ${String(deadlineMs)} ms, expected a rise of at least ${String(POC_GLINT_GAIN)}`,
  ];
}

export function canvasProblem(colours: number | undefined): string[] {
  if (colours === undefined) return ["the battle canvas could not be read"];
  if (colours >= MIN_COLOURS) return [];
  return [
    `the battle canvas is blank: ${String(colours)} distinct colours, expected at least ${String(MIN_COLOURS)}`,
  ];
}

async function evaluate(page: Cdp, expression: string, awaitPromise = false): Promise<unknown> {
  const reply = await page.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise,
  });
  return (reply.result as { value?: unknown } | undefined)?.value;
}

function setSpeed(
  scope: { __simWorkers?: { postMessage(m: unknown): void }[] },
  value: number,
): void {
  for (const worker of scope.__simWorkers ?? []) {
    worker.postMessage({ type: "control", action: "speed", value });
  }
}

const speedScript = (value: number): string => `(${setSpeed.toString()})(window, ${String(value)})`;

async function readGlint(page: Cdp): Promise<number | undefined> {
  return parseGlint(await evaluate(page, READ_GLINT));
}

async function waitForGain(
  page: Cdp,
  start: number | undefined,
  deadlineMs: number,
): Promise<number | undefined> {
  let latest = start;
  for (let waited = 0; waited < deadlineMs; waited += POLL_MS) {
    latest = await readGlint(page);
    if (start !== undefined && latest !== undefined && latest - start >= POC_GLINT_GAIN) break;
    await sleep(POLL_MS);
  }
  return latest;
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
  const width = Math.floor(box.width / 2);
  const surface = new OffscreenCanvas(width, box.height);
  const context = surface.getContext("2d");
  if (!context) return undefined;
  context.drawImage(bitmap, box.left, box.top, width, box.height, 0, 0, width, box.height);
  const pixels = context.getImageData(0, 0, width, box.height).data;
  const seen = new Set<number>();
  for (let at = 0; at < pixels.length; at += 4) {
    seen.add(((pixels[at] >> 4) << 8) | ((pixels[at + 1] >> 4) << 4) | (pixels[at + 2] >> 4));
  }
  return seen.size;
}

async function captureBattle(page: Cdp, path: string | undefined): Promise<string> {
  const shot = String((await page.send("Page.captureScreenshot", { format: "png" })).data);
  if (path) writeFileSync(path, Buffer.from(shot, "base64"));
  return shot;
}

async function canvasColours(page: Cdp, png: string): Promise<number | undefined> {
  const call = `(${countColours.toString()})(window, ${JSON.stringify(png)})`;
  const value = await evaluate(page, call, true);
  return typeof value === "number" ? value : undefined;
}

export async function economyProblems(page: Cdp, options: EconomyOptions = {}): Promise<string[]> {
  const deadlineMs = options.deadlineMs ?? DEADLINE_MS;
  const start = await readGlint(page);
  await evaluate(page, speedScript(SIM_SPEED));
  const latest = await waitForGain(page, start, deadlineMs);
  await evaluate(page, speedScript(NORMAL_SPEED));
  const png = await captureBattle(page, options.screenshotPath);
  return [
    ...gainProblem(start, latest, deadlineMs),
    ...canvasProblem(await canvasColours(page, png)),
  ];
}
