import type { Cdp } from "./cdp.ts";
import { waitFor } from "./commandWire.ts";
import { playJourney } from "./journey.ts";
import { evaluate } from "./page.ts";

const WORKER_WAIT_MS = 10000;

export async function startFreshBattle(page: Cdp): Promise<string | undefined> {
  const url = String(await evaluate(page, "location.href"));
  await page.send("Page.navigate", { url });
  try {
    await playJourney(page);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const workerUp = async (): Promise<boolean> =>
    (await evaluate(page, "(window.__simWorkers ?? []).length > 0")) === true;
  return (await waitFor(workerUp, WORKER_WAIT_MS)) ? undefined : "no sim worker started";
}
