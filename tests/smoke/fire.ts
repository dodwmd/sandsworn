import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { scan } from "./screenScan.ts";

const TRACER_RGB = [77, 255, 242];
const IMPACT_RGB = [251, 248, 172];
const MIN_PIXELS = 20;
const ATTEMPTS = 6;
const SETTLE_MS = 40;
const RECORD_MS = 400;
const FADE_POLL_MS = 500;
const FADE_LIMIT_MS = 15000;
const SHOT_LENGTH_TILES = 4;

interface Shot {
  readonly ok: boolean;
}

function installRecorder(scope: {
  __simWorkers?: EventTarget[];
  __lastSnapshot?: unknown;
  __fireWired?: boolean;
}): boolean {
  const worker = scope.__simWorkers?.[0];
  if (!worker) return false;
  if (scope.__fireWired) return true;
  scope.__fireWired = true;
  worker.addEventListener("message", (event) => {
    const data = (event as MessageEvent<{ type?: string }>).data;
    if (data.type === "snapshot") scope.__lastSnapshot = data;
  });
  return true;
}

interface LastSnapshot {
  tick: number;
  entities: {
    id: ArrayLike<number>;
    x: ArrayLike<number>;
    y: ArrayLike<number>;
    owner: ArrayLike<number>;
  };
}

function injectShot(
  scope: { __simWorkers?: EventTarget[]; __lastSnapshot?: unknown },
  length: number,
): Shot {
  const last = scope.__lastSnapshot as LastSnapshot | undefined;
  const worker = scope.__simWorkers?.[0];
  const row = last ? Array.from(last.entities.owner).findIndex((owner) => owner === 0) : -1;
  if (!last || !worker || row < 0) return { ok: false };
  const x = last.entities.x[row] + 0.5;
  const y = last.entities.y[row] + 0.5;
  const event = { type: "unitFired", id: last.entities.id[row], owner: 0, x, y };
  const events = [{ ...event, targetX: x + length, targetY: y }];
  const snapshot = { ...last, tick: last.tick + 1, events };
  worker.dispatchEvent(new MessageEvent("message", { data: snapshot }));
  return { ok: true };
}

async function fireShot(page: Cdp): Promise<boolean> {
  const script = `(${injectShot.toString()})(window, ${String(SHOT_LENGTH_TILES)})`;
  const shot = (await evaluate(page, script)) as Shot | undefined;
  return shot?.ok === true;
}

async function drawnAfterFiring(
  page: Cdp,
  rgb: number[],
  before: number,
): Promise<boolean | undefined> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (!(await fireShot(page))) return undefined;
    await sleep(SETTLE_MS);
    if ((await scan(page, rgb)).count - before >= MIN_PIXELS) return true;
  }
  return false;
}

async function fadedAway(page: Cdp, rgb: number[], before: number): Promise<boolean> {
  for (let waited = 0; waited < FADE_LIMIT_MS; waited += FADE_POLL_MS) {
    await sleep(FADE_POLL_MS);
    if ((await scan(page, rgb)).count - before < MIN_PIXELS) return true;
  }
  return false;
}

export async function fireProblems(page: Cdp): Promise<string[]> {
  const wired = await evaluate(page, `(${installRecorder.toString()})(window)`);
  if (wired !== true) return ["no sim worker to record snapshots from for the fire check"];
  await sendControl(page, { type: "control", action: "resume" });
  await sleep(RECORD_MS);
  const problems: string[] = [];
  for (const [name, rgb] of [
    ["tracer", TRACER_RGB],
    ["impact flash", IMPACT_RGB],
  ] as const) {
    const before = (await scan(page, [...rgb])).count;
    const drawn = await drawnAfterFiring(page, [...rgb], before);
    if (drawn === undefined) return ["no own unit snapshot to fire a tracer from"];
    if (!drawn) problems.push(`a unitFired event drew no ${name} on the canvas`);
    else if (!(await fadedAway(page, [...rgb], before)))
      problems.push(`the ${name} of a unitFired event never left the canvas`);
  }
  return problems;
}
