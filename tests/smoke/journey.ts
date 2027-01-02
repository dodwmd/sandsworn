import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";

const JOURNEY = ["Start", "Play The Meridian Combine", "Continue"];
const POLL_MS = 100;
const WAIT_MS = 10000;
const STEP_MS = 400;

async function clickButton(page: Cdp, label: string): Promise<void> {
  const script = `(() => {
    const b = [...document.querySelectorAll("#ui button")].find((x) => x.textContent === ${JSON.stringify(label)});
    if (b) b.click();
    return Boolean(b);
  })()`;
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    if ((await evaluate(page, script)) === true) return;
    await sleep(POLL_MS);
  }
  throw new Error(`button "${label}" never appeared`);
}

export async function playJourney(page: Cdp): Promise<void> {
  for (const label of JOURNEY) {
    await clickButton(page, label);
    await sleep(STEP_MS);
  }
}
