import type { Cdp } from "./cdp.ts";
import { waitFor } from "./commandWire.ts";
import { evaluate, sleep } from "./page.ts";
import { navigateWithProbe } from "./workerProbe.ts";

const JOURNEY = ["Start", "Play The Meridian Combine", "Continue"];
const POLL_MS = 100;
const WAIT_MS = 10000;
const STEP_MS = 400;

async function clickButton(page: Cdp, label: string): Promise<boolean> {
  const script = `(() => {
    const b = [...document.querySelectorAll("#ui button")].find((x) => x.textContent === ${JSON.stringify(label)});
    if (b) b.click();
    return Boolean(b);
  })()`;
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    if ((await evaluate(page, script)) === true) return true;
    await sleep(POLL_MS);
  }
  return false;
}

export async function startFreshBattle(page: Cdp): Promise<string | undefined> {
  const url = String(await evaluate(page, "location.href"));
  await navigateWithProbe(page, url);
  for (const label of JOURNEY) {
    if (!(await clickButton(page, label))) return `button "${label}" never appeared`;
    await sleep(STEP_MS);
  }
  const workerUp = async (): Promise<boolean> =>
    (await evaluate(page, "(window.__simWorkers ?? []).length > 0")) === true;
  return (await waitFor(workerUp, WAIT_MS)) ? undefined : "no sim worker started";
}
