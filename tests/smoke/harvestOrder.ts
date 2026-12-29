import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl, sleep } from "./page.ts";
import { click, scan, type Point } from "./screenScan.ts";

const GLINT_RGB = [223, 128, 32];
const POLL_MS = 250;
const ORDER_WAIT_MS = 3000;
const REACH_WAIT_MS = 60000;
const FAR_TILES = 4;
const REACH_TILES = 2.5;
const SIM_SPEED = 4;
const NORMAL_SPEED = 1;

const RECORD = `(() => {
  window.__sentCommands = [];
  window.__rows = new Map();
  const worker = (window.__simWorkers ?? [])[0];
  const post = worker.postMessage.bind(worker);
  worker.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.type !== "snapshot") return;
    window.__rows = new Map(Array.from(data.entities.id, (id, row) => [id, {
      x: data.entities.x[row], y: data.entities.y[row],
    }]));
  });
  worker.postMessage = (message, ...rest) => {
    if (message && message.type === "commands") window.__sentCommands.push(...message.cmds);
    return post(message, ...rest);
  };
})()`;
const READ_COMMANDS = `window.__sentCommands ?? []`;
const READ_ROWS = `Object.fromEntries(window.__rows ?? [])`;

type Positions = Record<string, { x: number; y: number } | undefined>;
interface Command {
  type: string;
  unitIds?: number[];
  x?: number;
  y?: number;
}

const commands = async (page: Cdp): Promise<Command[]> =>
  ((await evaluate(page, READ_COMMANDS)) as Command[] | undefined) ?? [];
const positions = async (page: Cdp): Promise<Positions> =>
  ((await evaluate(page, READ_ROWS)) as Positions | undefined) ?? {};

async function waitFor(check: () => Promise<boolean>, limitMs: number): Promise<boolean> {
  for (let waited = 0; waited < limitMs; waited += POLL_MS) {
    if (await check()) return true;
    await sleep(POLL_MS);
  }
  return false;
}

const distance = (at: { x: number; y: number } | undefined, cell: Point): number =>
  at ? Math.hypot(at.x - (cell.x + 0.5), at.y - (cell.y + 0.5)) : Infinity;

async function orderAt(
  page: Cdp,
  spot: Point,
): Promise<{ order: Command; before: Positions } | null> {
  const already = (await commands(page)).length;
  const before = await positions(page);
  await click(page, spot, "right");
  let order: Command | undefined;
  await waitFor(async () => {
    order = (await commands(page)).slice(already).find((command) => command.type === "harvest");
    return order !== undefined;
  }, ORDER_WAIT_MS);
  return order ? { order, before } : null;
}

async function reachesTarget(page: Cdp, ids: string[], cell: Point): Promise<boolean> {
  await sendControl(page, { type: "control", action: "speed", value: SIM_SPEED });
  const reached = await waitFor(async () => {
    const now = await positions(page);
    return ids.some((id) => distance(now[id], cell) <= REACH_TILES);
  }, REACH_WAIT_MS);
  await sendControl(page, { type: "control", action: "speed", value: NORMAL_SPEED });
  return reached;
}

export async function harvestOrderProblems(page: Cdp): Promise<string[]> {
  const { spots } = await scan(page, GLINT_RGB);
  if (spots.length === 0) return ["no glint tile was visible to right-click"];
  await evaluate(page, RECORD);
  await sleep(POLL_MS * 2);
  for (const spot of spots) {
    const sentOrder = await orderAt(page, spot);
    if (!sentOrder) return ["a real right click on glint sent no harvest order"];
    const { order, before } = sentOrder;
    const cell = { x: order.x ?? NaN, y: order.y ?? NaN };
    const far = (order.unitIds ?? [])
      .map(String)
      .filter((id) => distance(before[id], cell) >= FAR_TILES);
    if (far.length === 0) continue;
    return (await reachesTarget(page, far, cell))
      ? []
      : ["an ordered harvester never reached the glint tile it was sent to"];
  }
  return ["no glint tile was far enough from the ordered harvesters to prove the order"];
}
