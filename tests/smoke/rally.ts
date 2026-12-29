import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";

const RALLY_CELL = { x: 10, y: 12 };
const POLL_MS = 100;
const WAIT_MS = 5000;
const SETTLE_MS = 500;
const OWN = 0;
const STRUCTURE_KIND = 2;

interface Rows {
  readonly owner: number[];
  readonly kind: number[];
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
      owner: Array.from(e.owner),
      kind: Array.from(e.kind),
      rallyX: Array.from(e.rallyX),
      rallyY: Array.from(e.rallyY),
    };
  });
})()`;

const rallyCommands = (producers: number[]): string =>
  `(window.__simWorkers ?? [])[0].postMessage({ type: "commands", cmds: ${JSON.stringify(
    producers.map((producerId) => ({ type: "setRally", producerId, ...RALLY_CELL })),
  )} })`;

async function rows(page: Cdp): Promise<(Rows & { id: number[] }) | null> {
  return (await evaluate(page, "window.__rallyRows")) as (Rows & { id: number[] }) | null;
}

function ownStructures(snapshot: Rows & { id: number[] }): number[] {
  return snapshot.id.filter(
    (_, row) => snapshot.owner[row] === OWN && snapshot.kind[row] === STRUCTURE_KIND,
  );
}

function rallyProblems(snapshot: Rows & { id: number[] }): string[] {
  const rows = snapshot.id.length;
  if (snapshot.rallyX.length !== rows || snapshot.rallyY.length !== rows)
    return ["the snapshot rally columns do not have one value per entity"];
  const phantom = snapshot.rallyX.some((x, row) => x !== 0 || snapshot.rallyY[row] !== 0);
  return phantom ? ["a rally point showed up though no producer could take one"] : [];
}

export async function rallyProblemsOf(page: Cdp): Promise<string[]> {
  await evaluate(page, WATCH);
  let first = await rows(page);
  for (let waited = 0; !first && waited < WAIT_MS; waited += POLL_MS) {
    await sleep(POLL_MS);
    first = await rows(page);
  }
  if (!first) return ["no snapshot arrived to read rally points from"];
  await evaluate(page, rallyCommands(ownStructures(first)));
  await sleep(SETTLE_MS);
  const latest = await rows(page);
  return latest ? rallyProblems(latest) : ["the snapshots stopped"];
}
