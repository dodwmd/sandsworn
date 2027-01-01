import { TICKS_PER_SECOND } from "../../src/shared/tickRate.ts";
import type { Cdp } from "./cdp.ts";
import { sentCommands, waitFor } from "./commandWire.ts";
import { saveScreenshot } from "./failureShot.ts";
import { pressEnter, pressKey } from "./keys.ts";
import { evaluate, sleep } from "./page.ts";
import { BARRACKS } from "./producerBuild.ts";
import {
  CANCEL_BUTTONS,
  UNIT_BUTTONS,
  clickButton,
  readPanel,
  type PanelState,
} from "./producerPanel.ts";

const UNIT_NAME = "Rifle Squad";
const KEY_U = 85;
const WAIT_MS = 6000;
const COMPLETION_TICKS = 120 * TICKS_PER_SECOND;
const COMPLETION_WALL_CAP_MS = 600000;
const POLL_MS = 250;
const QUEUE_LIMIT = 5;
const MARK_BASELINE = "window.__ownBaseline = new Set(window.__ownDefs.keys())";
const NEWEST_SAME_DEF = `(() => {
  const counts = new Map();
  for (const [id, def] of window.__ownDefs) {
    if (!window.__ownBaseline.has(id)) counts.set(def, (counts.get(def) ?? 0) + 1);
  }
  return Math.max(0, ...counts.values());
})()`;

const sameDefBuilt = async (page: Cdp): Promise<number> =>
  Number(await evaluate(page, NEWEST_SAME_DEF));

const queueLength = async (page: Cdp): Promise<number> =>
  (await readPanel(page))?.queue.length ?? 0;

async function sentSince(page: Cdp, before: number, type: string): Promise<number> {
  return (await sentCommands(page)).slice(before).filter((c) => c.type === type).length;
}

export function listingProblems(panel: PanelState | null): string[] {
  if (!panel) return [`selecting the ${BARRACKS} showed no structure panel`];
  const names = panel.units.map((unit) => unit.text);
  const problems: string[] = [];
  if (!panel.unitsShown) problems.push("the selected Barracks listed no units to train");
  if (names.length !== 1 || !names[0].startsWith(UNIT_NAME)) {
    problems.push(`the Barracks panel listed ${names.join(" | ")} instead of only ${UNIT_NAME}`);
  }
  return problems;
}

async function queueThree(page: Cdp): Promise<string[]> {
  const before = (await sentCommands(page)).length;
  for (let n = 0; n < 3; n++) await clickButton(page, UNIT_BUTTONS, 0);
  const sent = await sentSince(page, before, "queueUnit");
  const shown = await waitFor(async () => (await queueLength(page)) >= 3, WAIT_MS);
  return [
    ...(sent === 3 ? [] : [`three panel clicks sent ${String(sent)} queueUnit commands`]),
    ...(shown ? [] : ["the Barracks panel never showed three queued units"]),
  ];
}

async function progressProblems(page: Cdp): Promise<string[]> {
  const moving = await waitFor(async () => {
    const first = (await readPanel(page))?.queue[0] ?? "";
    return first.endsWith("%") && !first.endsWith(" 0%");
  }, WAIT_MS);
  return moving ? [] : ["the first queued unit never showed progress above 0%"];
}

async function cancelProblems(page: Cdp): Promise<string[]> {
  const before = (await sentCommands(page)).length;
  const rows = await queueLength(page);
  if (!(await clickButton(page, CANCEL_BUTTONS, rows - 1))) return ["no cancel button to press"];
  const cancels = await sentSince(page, before, "cancelQueue");
  const shrunk = await waitFor(async () => (await queueLength(page)) < rows, WAIT_MS);
  return [
    ...(cancels === 1 ? [] : [`one cancel click sent ${String(cancels)} commands`]),
    ...(shrunk ? [] : ["the queue kept its row after cancelling it"]),
  ];
}

const simTick = async (page: Cdp): Promise<number> =>
  Number(await evaluate(page, "window.__simTick ?? 0"));

async function waitForSimTicks(
  page: Cdp,
  check: () => Promise<boolean>,
  ticks: number,
): Promise<boolean> {
  const start = await simTick(page);
  for (let waited = 0; waited < COMPLETION_WALL_CAP_MS; waited += POLL_MS) {
    if (await check()) return true;
    if ((await simTick(page)) - start >= ticks) return false;
    await sleep(POLL_MS);
  }
  return false;
}

async function completionProblems(page: Cdp): Promise<string[]> {
  const arrived = await waitForSimTicks(
    page,
    async () => (await sameDefBuilt(page)) >= 2,
    COMPLETION_TICKS,
  );
  const drained = await waitFor(async () => (await queueLength(page)) === 0, WAIT_MS);
  const seen = `${String(await sameDefBuilt(page))} new units of one kind`;
  return [
    ...(arrived ? [] : [`the two remaining queued units never appeared (${seen})`]),
    ...(drained ? [] : ["the producer queue did not empty after the units were built"]),
  ];
}

async function keyboardProblems(page: Cdp): Promise<string[]> {
  await evaluate(page, "document.activeElement?.blur()");
  const before = (await sentCommands(page)).length;
  await pressKey(page, "u", "KeyU", KEY_U);
  const focused = await evaluate(
    page,
    `document.activeElement?.closest(".ui-structure-units") !== null`,
  );
  await pressEnter(page);
  const sent = await sentSince(page, before, "queueUnit");
  return [
    ...(focused === true ? [] : ["U did not focus the selected producer's unit list"]),
    ...(sent === 1 ? [] : [`U then Enter sent ${String(sent)} queueUnit commands`]),
  ];
}

export async function fillQueueProblems(page: Cdp): Promise<string[]> {
  const before = (await sentCommands(page)).length;
  await clickButton(page, UNIT_BUTTONS, 0, true);
  const sent = await sentSince(page, before, "queueUnit");
  const refused = await waitFor(async () => {
    const unit = (await readPanel(page))?.units[0];
    return unit?.disabled === true && /Queue full|Not enough glint/.test(unit.text);
  }, WAIT_MS);
  const range = sent >= 1 && sent <= QUEUE_LIMIT;
  return [
    ...(range ? [] : [`a shift click sent ${String(sent)} queueUnit commands`]),
    ...(refused ? [] : ["a full queue left the unit enabled with no reason"]),
  ];
}

export async function cancelAll(page: Cdp): Promise<void> {
  for (let cancelled = 0; cancelled < QUEUE_LIMIT; cancelled++) {
    if ((await queueLength(page)) === 0) return;
    if (!(await clickButton(page, CANCEL_BUTTONS, 0))) return;
  }
}

export async function queueFlowProblems(page: Cdp): Promise<string[]> {
  await evaluate(page, MARK_BASELINE);
  const problems = [...(await queueThree(page)), ...(await progressProblems(page))];
  const shot = process.env.SMOKE_PRODUCER_SCREENSHOT;
  if (shot) await saveScreenshot(page, `${shot}-queued.png`);
  problems.push(...(await cancelProblems(page)));
  problems.push(...(await completionProblems(page)));
  problems.push(...(await keyboardProblems(page)));
  return problems;
}

export async function shiftEnterProblems(page: Cdp): Promise<string[]> {
  await evaluate(page, "document.activeElement?.blur()");
  const before = (await sentCommands(page)).length;
  await pressKey(page, "u", "KeyU", KEY_U);
  await pressEnter(page, true);
  const sent = await sentSince(page, before, "queueUnit");
  return sent === QUEUE_LIMIT
    ? []
    : [`U then Shift+Enter sent ${String(sent)} queueUnit commands, not ${String(QUEUE_LIMIT)}`];
}
