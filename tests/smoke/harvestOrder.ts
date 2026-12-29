import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, scan, type Point } from "./screenScan.ts";

const GLINT_RGB = [223, 128, 32];
const POLL_MS = 100;
const CARRIER_WAIT_MS = 120000;
const SIM_SPEED = 4;
const NORMAL_SPEED = 1;
const TO_REFINERY = 3;
const ORDER_WAIT_MS = 3000;

const FAR_TILES = 4;
const REACH_TILES = 2.5;
const REACH_WAIT_MS = 8000;
const MINING = 2;
const UNLOADING = 4;

const RECORD = `(() => {
  window.__sentCommands = [];
  window.__rows = new Map();
  window.__track = null;
  window.__near = {};
  window.__bad = {};
  const worker = (window.__simWorkers ?? [])[0];
  const post = worker.postMessage.bind(worker);
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    const rows = new Map(Array.from(data.entities.id, (id, row) => [id, {
      x: data.entities.x[row], y: data.entities.y[row],
      state: data.entities.state[row], cargo: data.entities.cargo[row],
    }]));
    const track = window.__track;
    if (track) {
      for (const id of track.ids) {
        const now = rows.get(id);
        if (!now) continue;
        if (now.state === ${String(TO_REFINERY)} || now.state === ${String(UNLOADING)}) window.__bad[id] = true;
        const away = Math.hypot(now.x - (track.x + 0.5), now.y - (track.y + 0.5));
        if (away <= ${String(REACH_TILES)} && !window.__bad[id]) window.__near[id] = true;
      }
    }
    window.__rows = rows;
  });
  worker.postMessage = (message, ...rest) => {
    if (message && message.type === "commands") window.__sentCommands.push(...message.cmds);
    return post(message, ...rest);
  };
})()`;
const SOMEONE_MINING = `[...window.__rows.values()].some((row) => row.state === ${String(MINING)} && row.cargo > 0)`;
const MINERS = `Object.fromEntries([...window.__rows].filter(([, row]) => row.state === ${String(MINING)}))`;
const READ_COMMANDS = `window.__sentCommands`;
const READ_NEAR = `Object.keys(window.__near)`;

interface Command {
  type: string;
  unitIds?: number[];
  x?: number;
  y?: number;
}

async function waitFor(check: () => Promise<boolean>, limitMs: number): Promise<boolean> {
  for (let waited = 0; waited < limitMs; waited += POLL_MS) {
    if (await check()) return true;
    await sleep(POLL_MS);
  }
  return false;
}

const holds = async (page: Cdp, expression: string): Promise<boolean> =>
  (await evaluate(page, expression)) === true;

interface Order {
  command: Command;
  miners: Record<string, { x: number; y: number } | undefined>;
}

async function orderAt(page: Cdp, spot: Point): Promise<Order | null> {
  const already = ((await evaluate(page, READ_COMMANDS)) as Command[]).length;
  const miners = (await evaluate(page, MINERS)) as Order["miners"];
  await click(page, spot, "right");
  let command: Command | undefined;
  await waitFor(async () => {
    const all = (await evaluate(page, READ_COMMANDS)) as Command[];
    command = all.slice(already).find((entry) => entry.type === "harvest");
    return command !== undefined;
  }, ORDER_WAIT_MS);
  return command ? { command, miners } : null;
}

const away = (at: { x: number; y: number } | undefined, cell: Point): number =>
  at ? Math.hypot(at.x - (cell.x + 0.5), at.y - (cell.y + 0.5)) : -1;

async function reaches(page: Cdp, ids: number[], cell: Point): Promise<boolean> {
  await evaluate(
    page,
    `window.__bad = {}; window.__near = {}; window.__track = ${JSON.stringify({ ids, ...cell })}`,
  );
  return waitFor(async () => {
    const got = (await evaluate(page, READ_NEAR)) as string[];
    return got.length > 0;
  }, REACH_WAIT_MS);
}

export async function harvestOrderProblems(page: Cdp): Promise<string[]> {
  const { spots } = await scan(page, GLINT_RGB);
  if (spots.length === 0) return ["no glint tile was visible to right-click"];
  await evaluate(page, RECORD);
  await sendControl(page, { type: "control", action: "speed", value: SIM_SPEED });
  const mining = await waitFor(() => holds(page, SOMEONE_MINING), CARRIER_WAIT_MS);
  await sendControl(page, { type: "control", action: "speed", value: NORMAL_SPEED });
  if (!mining) return ["no harvester started mining, so an order could not be checked"];
  for (const spot of spots) {
    const sent = await orderAt(page, spot);
    if (!sent) return ["a real right click on glint sent no harvest order"];
    const cell = { x: sent.command.x ?? NaN, y: sent.command.y ?? NaN };
    const far = (sent.command.unitIds ?? []).filter(
      (id) => away(sent.miners[String(id)], cell) >= FAR_TILES,
    );
    if (far.length === 0) continue;
    return (await reaches(page, far, cell))
      ? []
      : ["a harvester that was mining far from the clicked glint never walked there"];
  }
  return ["no glint tile was far enough from a mining harvester to prove the order"];
}
