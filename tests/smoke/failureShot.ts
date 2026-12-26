import { writeFileSync } from "node:fs";
import type { Cdp } from "./cdp.ts";

export interface PageHolder {
  page?: Cdp;
}

const FAILURE_SHOT_TIMEOUT_MS = 5000;

export async function saveScreenshot(page: Cdp, path: string, timeoutMs?: number): Promise<void> {
  const shot = await page.send("Page.captureScreenshot", { format: "png" }, timeoutMs);
  writeFileSync(path, Buffer.from(String(shot.data), "base64"));
}

export async function saveFailureScreenshot(
  page: Cdp | undefined,
  path: string | undefined,
  log: (line: string) => void,
): Promise<void> {
  if (!path) return;
  if (!page) {
    log("smoke: no browser page exists, no failure screenshot written");
    return;
  }
  try {
    await saveScreenshot(page, path, FAILURE_SHOT_TIMEOUT_MS);
    log(`smoke: failure screenshot written to ${path}`);
  } catch (error) {
    log(
      `smoke: failure screenshot not written: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export interface FailureCapture {
  path: string | undefined;
  log: (line: string) => void;
  interrupted: () => boolean;
}

export async function runCapturingFailure<T>(
  work: (holder: PageHolder) => Promise<T>,
  capture: FailureCapture,
): Promise<T> {
  const holder: PageHolder = {};
  try {
    return await work(holder);
  } catch (error) {
    if (!capture.interrupted()) await saveFailureScreenshot(holder.page, capture.path, capture.log);
    throw error;
  }
}
