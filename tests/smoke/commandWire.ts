import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";

const POLL_MS = 100;
const WORKING_WAIT_MS = 30000;

export interface Command {
  type: string;
  unitIds?: number[];
  x?: number;
  y?: number;
}

const RECORD = `(() => {
  window.__sentCommands = [];
  window.__simEvents ??= [];
  window.__workingRows ??= {};
  if (window.__wired) return;
  window.__wired = true;
  window.__worked = {};
  window.__tiles = {};
  window.__glint = {};
  window.__states = {};
  window.__owners = {};
  const worker = (window.__simWorkers ?? [])[0];
  const post = worker.postMessage.bind(worker);
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    for (const event of data.events) {
      if (!["unitFired", "wyrmWarning"].includes(event.type))
        window.__simEvents.push({ tick: data.tick, ...event });
    }
    data.entities.id.forEach((id, row) => {
      const state = data.entities.state[row];
      if (state !== 0) window.__workingRows[data.entities.def[row]] = { id, def: data.entities.def[row], state };
    });
    for (let i = 0; i < data.glint.length; i += 2) window.__glint[data.glint[i]] = data.glint[i + 1];
    data.entities.id.forEach((id, row) => {
      if (data.entities.state[row] !== 0) window.__worked[id] = true;
      window.__states[id] = data.entities.state[row];
      window.__owners[id] = data.entities.owner[row];
      window.__tiles[id] = [Math.floor(data.entities.x[row]), Math.floor(data.entities.y[row])];
    });
  });
  worker.postMessage = (message, ...rest) => {
    if (message && message.type === "commands") window.__sentCommands.push(...message.cmds);
    return post(message, ...rest);
  };
})()`;

export async function recordWire(page: Cdp): Promise<void> {
  await evaluate(page, RECORD);
}

export async function sentCommands(page: Cdp): Promise<Command[]> {
  return ((await evaluate(page, `window.__sentCommands`)) as Command[] | undefined) ?? [];
}

export async function workingIds(page: Cdp): Promise<number[]> {
  const worked = (await evaluate(page, `Object.keys(window.__worked)`)) as string[] | undefined;
  return (worked ?? []).map(Number);
}

export async function tilesOf(page: Cdp): Promise<Record<string, [number, number] | undefined>> {
  return ((await evaluate(page, `window.__tiles`)) ?? {}) as Record<string, [number, number]>;
}

export async function statesOf(page: Cdp): Promise<Record<string, number | undefined>> {
  return ((await evaluate(page, `window.__states`)) ?? {}) as Record<string, number>;
}

export async function ownersOf(page: Cdp): Promise<Record<string, number | undefined>> {
  return ((await evaluate(page, `window.__owners`)) ?? {}) as Record<string, number>;
}

export async function waitFor(check: () => Promise<boolean>, limitMs: number): Promise<boolean> {
  for (let waited = 0; waited < limitMs; waited += POLL_MS) {
    if (await check()) return true;
    await sleep(POLL_MS);
  }
  return false;
}

export async function commandAfter(
  page: Cdp,
  seen: number,
  type: string,
  limitMs: number,
): Promise<Command | undefined> {
  let found: Command | undefined;
  await waitFor(async () => {
    found = (await sentCommands(page)).slice(seen).find((command) => command.type === type);
    return found !== undefined;
  }, limitMs);
  return found;
}

export async function waitForWorkers(page: Cdp): Promise<boolean> {
  return waitFor(async () => (await workingIds(page)).length > 0, WORKING_WAIT_MS);
}

const byNumber = (a: number, b: number): number => a - b;

export const sameIds = (a: readonly number[], b: readonly number[]): boolean =>
  [...a].sort(byNumber).join() === [...b].sort(byNumber).join();

export async function glintPairs(page: Cdp): Promise<Record<string, number | undefined>> {
  return ((await evaluate(page, `window.__glint`)) ?? {}) as Record<string, number>;
}
