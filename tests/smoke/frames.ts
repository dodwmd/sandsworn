import { createHash } from "node:crypto";
import type { Cdp } from "./cdp.ts";
import { sleep } from "./page.ts";

const FRAME_GAP_MS = 300;
const SETTLE_TRIES = 20;

export async function frameHash(page: Cdp): Promise<string> {
  await sleep(FRAME_GAP_MS);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  return createHash("sha256").update(String(shot.data)).digest("hex");
}

export async function settledFrameHash(page: Cdp): Promise<string | undefined> {
  let previous = await frameHash(page);
  for (let tries = 0; tries < SETTLE_TRIES; tries++) {
    const current = await frameHash(page);
    if (current === previous) return current;
    previous = current;
  }
  return undefined;
}
