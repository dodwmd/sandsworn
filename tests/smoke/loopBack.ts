import type { Cdp } from "./cdp.ts";
import { waitFor } from "./commandWire.ts";
import { evaluate, sendControl } from "./page.ts";

const LOOP_SPEED = 4;
const NORMAL_SPEED = 1;
const LOOP_WAIT_MS = 40000;
const UNLOADING = 4;
const TO_GLINT = 1;
const LOCAL_PLAYER = 0;

const WATCH_LOOPS = `(() => {
  window.__loopedBack = {};
  const unloaded = {};
  const worker = (window.__simWorkers ?? [])[0];
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    data.entities.id.forEach((id, row) => {
      if (data.entities.owner[row] !== ${String(LOCAL_PLAYER)}) return;
      const state = data.entities.state[row];
      if (state === ${String(UNLOADING)}) unloaded[id] = true;
      else if (state === ${String(TO_GLINT)} && unloaded[id]) window.__loopedBack[id] = true;
    });
  });
})()`;

const READ_LOOPED = `Object.keys(window.__loopedBack ?? {}).length`;

async function loopedCount(page: Cdp): Promise<number> {
  return Number(await evaluate(page, READ_LOOPED));
}

export async function loopBackProblems(page: Cdp): Promise<string[]> {
  await evaluate(page, WATCH_LOOPS);
  await sendControl(page, { type: "control", action: "speed", value: LOOP_SPEED });
  const looped = await waitFor(async () => (await loopedCount(page)) > 0, LOOP_WAIT_MS);
  await sendControl(page, { type: "control", action: "speed", value: NORMAL_SPEED });
  return looped
    ? []
    : ["an ordered harvester unloaded but never headed back to the glint field on its own"];
}
