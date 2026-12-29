import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { pauseSim } from "./workerProbe.ts";

const POLL_MS = 100;
const WAIT_MS = 5000;
const SETTLE_MS = 500;

interface Rows {
  readonly id: number[];
  readonly rallyX: number[];
  readonly rallyY: number[];
}

const WATCH = `(() => {
  window.__rallyRows = null;
  const worker = (window.__simWorkers ?? [])[0];
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    const e = data.entities;
    window.__rallyRows = {
      id: Array.from(e.id),
      rallyX: Array.from(e.rallyX),
      rallyY: Array.from(e.rallyY),
    };
  });
})()`;

async function rows(page: Cdp): Promise<Rows | null> {
  return (await evaluate(page, "window.__rallyRows")) as Rows | null;
}

function rallyProblems(snapshot: Rows): string[] {
  const rows = snapshot.id.length;
  if (snapshot.rallyX.length !== rows || snapshot.rallyY.length !== rows)
    return ["the snapshot rally columns do not have one value per entity"];
  const phantom = snapshot.rallyX.some((x, row) => x !== 0 || snapshot.rallyY[row] !== 0);
  return phantom ? ["a rally point showed up though no producer was ever given one"] : [];
}

export async function rallyProblemsOf(page: Cdp): Promise<string[]> {
  await sendControl(page, { type: "control", action: "resume" });
  await evaluate(page, WATCH);
  let first = await rows(page);
  for (let waited = 0; !first && waited < WAIT_MS; waited += POLL_MS) {
    await sleep(POLL_MS);
    first = await rows(page);
  }
  if (!first) return ["no snapshot arrived to read rally points from"];
  await sleep(SETTLE_MS);
  const latest = await rows(page);
  await pauseSim(page);
  return latest ? rallyProblems(latest) : ["the snapshots stopped"];
}
