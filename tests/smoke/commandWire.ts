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
  if (window.__wired) return;
  window.__wired = true;
  window.__worked = {};
  window.__tiles = {};
  window.__glint = {};
  window.__tick = 0;
  window.__states = {};
  window.__owners = {};
  window.__present = [];
  window.__cargo = {};
  const worker = (window.__simWorkers ?? [])[0];
  const post = worker.postMessage.bind(worker);
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    window.__tick = data.tick;
    window.__present = Array.from(data.entities.id);
    for (let i = 0; i < data.glint.length; i += 2) window.__glint[data.glint[i]] = data.glint[i + 1];
    data.entities.id.forEach((id, row) => {
      if (data.entities.state[row] !== 0) window.__worked[id] = true;
      window.__states[id] = data.entities.state[row];
      window.__cargo[id] = data.entities.cargo[row];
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

export async function glintAmount(page: Cdp, tile: number): Promise<number | undefined> {
  return (await evaluate(page, `window.__glint[${String(tile)}]`)) as number | undefined;
}

export async function simTick(page: Cdp): Promise<number> {
  return ((await evaluate(page, `window.__tick`)) as number | undefined) ?? 0;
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

export async function presentOwnIds(page: Cdp, player: number): Promise<number[]> {
  const script = `window.__present.filter((id) => window.__owners[id] === ${String(player)})`;
  return ((await evaluate(page, script)) as number[] | undefined) ?? [];
}

export async function sendCommands(page: Cdp, cmds: readonly Command[]): Promise<void> {
  const call = `window.__simWorkers[0].postMessage({ type: "commands", cmds: ${JSON.stringify(cmds)} })`;
  await evaluate(page, call);
}

export async function glintPairs(page: Cdp): Promise<Record<string, number | undefined>> {
  return ((await evaluate(page, `window.__glint`)) ?? {}) as Record<string, number>;
}

export interface Waited {
  readonly met: boolean;
  readonly ticks: number;
  readonly wallMs: number;
}

const WAIT_POLL_MS = 250;

export async function waitTicks(
  page: Cdp,
  budget: { readonly ticks: number; readonly wallMs: number },
  check: () => Promise<boolean>,
): Promise<Waited> {
  const start = await simTick(page);
  const began = Date.now();
  for (;;) {
    const ticks = (await simTick(page)) - start;
    const wallMs = Date.now() - began;
    if (await check()) return { met: true, ticks, wallMs };
    if (ticks >= budget.ticks || wallMs >= budget.wallMs) return { met: false, ticks, wallMs };
    await sleep(WAIT_POLL_MS);
  }
}

export async function unitReport(page: Cdp, ids: readonly number[]): Promise<string> {
  const script = `${JSON.stringify(ids)}.map((id) => {
    const live = window.__present.includes(id) ? "live" : "gone";
    return id + ":" + live + ":state" + window.__states[id] + ":cargo" + window.__cargo[id] + "@" + window.__tiles[id];
  }).join(" ")`;
  return ((await evaluate(page, script)) as string | undefined) ?? "";
}
