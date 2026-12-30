import { createHash } from "node:crypto";
import type { Cdp } from "./cdp.ts";
import { pauseSim } from "./workerProbe.ts";

interface Point {
  x: number;
  y: number;
}

const SETTLE_MS = 300;
const KEY_X = 88;
const KEY_ONE = 49;
const KEY_W = 87;
const CTRL = 2;
const SHIFT = 8;
const HOLD_MS = 500;
const GRID_PX = 24;
const CENTRE: Point = { x: 640, y: 340 };
const SCAN_AREA = { left: 200, right: 1080, top: 120, bottom: 600 };
const BOX_FROM: Point = { x: 40, y: 40 };
const BOX_TO: Point = { x: 1240, y: 600 };
const EMPTY_SPOT: Point = { x: 40, y: 40 };

const RECORD_POSTS = `(() => {
  window.__posted = [];
  for (const worker of window.__simWorkers ?? []) {
    const original = worker.postMessage.bind(worker);
    worker.postMessage = (message, ...rest) => {
      window.__posted.push(message);
      return original(message, ...rest);
    };
    worker.addEventListener("message", (event) => {
      const data = event.data;
      if (data?.type !== "snapshot") return;
      const { id, def, owner } = data.entities;
      window.__lastMessage = data;
      window.__latest = { id: Array.from(id), def: Array.from(def), owner: Array.from(owner) };
    });
  }
})()`;

const READ_STOPS = `(window.__posted ?? [])
  .filter((m) => m.type === "commands")
  .flatMap((m) => m.cmds)
  .filter((c) => c.type === "stop")
  .map((c) => c.unitIds)`;

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

async function evaluate<T>(page: Cdp, expression: string): Promise<T | undefined> {
  const reply = await page.send("Runtime.evaluate", { expression, returnByValue: true });
  return (reply.result as { value?: T } | undefined)?.value;
}

async function stops(page: Cdp): Promise<number[][]> {
  return (await evaluate<number[][]>(page, READ_STOPS)) ?? [];
}

async function key(page: Cdp, code: string, vk: number, modifiers = 0): Promise<void> {
  const base = {
    code,
    key: code.replace(/^(Key|Digit)/, ""),
    windowsVirtualKeyCode: vk,
    modifiers,
  };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(SETTLE_MS);
}

async function mouse(page: Cdp, type: string, at: Point, clickCount: number): Promise<void> {
  await page.send("Input.dispatchMouseEvent", {
    type,
    ...at,
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount,
  });
}

async function click(page: Cdp, at: Point, clickCount = 1): Promise<void> {
  for (let count = 1; count <= clickCount; count++) {
    await mouse(page, "mousePressed", at, count);
    await mouse(page, "mouseReleased", at, count);
  }
}

async function boxSelect(page: Cdp): Promise<void> {
  await mouse(page, "mousePressed", BOX_FROM, 1);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...BOX_TO, buttons: 1 });
  await mouse(page, "mouseReleased", BOX_TO, 1);
}

async function selectionNow(page: Cdp): Promise<number[] | undefined> {
  const before = (await stops(page)).length;
  await key(page, "KeyX", KEY_X);
  const after = await stops(page);
  return after.length > before ? after.at(-1) : undefined;
}

function scanPoints(): Point[] {
  const points: Point[] = [];
  for (let x = SCAN_AREA.left; x <= SCAN_AREA.right; x += GRID_PX) {
    for (let y = SCAN_AREA.top; y <= SCAN_AREA.bottom; y += GRID_PX) points.push({ x, y });
  }
  const distance = (p: Point): number => Math.hypot(p.x - CENTRE.x, p.y - CENTRE.y);
  return points.sort((a, b) => distance(a) - distance(b));
}

async function* singleUnits(page: Cdp): AsyncGenerator<{ at: Point; ids: number[] }> {
  const seen = new Set<number>();
  for (const at of scanPoints()) {
    await click(page, at);
    const ids = await selectionNow(page);
    if (ids?.length !== 1 || seen.has(ids[0])) continue;
    seen.add(ids[0]);
    yield { at, ids };
  }
}

async function frameHash(page: Cdp): Promise<string> {
  await sleep(SETTLE_MS);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  return createHash("sha256").update(String(shot.data)).digest("hex");
}

async function groupProblems(page: Cdp, everyone: number[]): Promise<string[]> {
  await boxSelect(page);
  await key(page, "Digit1", KEY_ONE, CTRL);
  await click(page, EMPTY_SPOT);
  if ((await selectionNow(page)) !== undefined) return ["clicking empty ground kept a selection"];
  await key(page, "Digit1", KEY_ONE, SHIFT);
  const recalled = await selectionNow(page);
  const same = recalled?.join() === everyone.join();
  return same ? [] : ["Shift+1 did not recall the units that Ctrl+1 assigned"];
}

async function centreProblems(page: Cdp): Promise<string[]> {
  await click(page, EMPTY_SPOT);
  await boxSelect(page);
  await key(page, "Digit2", KEY_ONE + 1, CTRL);
  await page.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    code: "KeyW",
    key: "w",
    windowsVirtualKeyCode: KEY_W,
  });
  await sleep(HOLD_MS);
  await page.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    code: "KeyW",
    key: "w",
    windowsVirtualKeyCode: KEY_W,
  });
  const away = await frameHash(page);
  await key(page, "Digit2", KEY_ONE + 1, SHIFT);
  await key(page, "Digit2", KEY_ONE + 1, SHIFT);
  const problems: string[] = [];
  if ((await frameHash(page)) === away)
    problems.push("tapping Shift+2 twice did not centre the view");
  const speed = await evaluate<string>(
    page,
    `document.querySelector('#ui .ui-speed [aria-pressed="true"]')?.textContent ?? null`,
  );
  if (speed !== "1x") problems.push(`Shift+2 changed the game speed to ${String(speed)}`);
  return problems;
}

interface Roster {
  id: number[];
  def: number[];
  owner: number[];
}

const defOf = (roster: Roster, id: number): number | undefined => roster.def[roster.id.indexOf(id)];

async function doubleClickedFrom(page: Cdp, found: { at: Point }): Promise<number[]> {
  await click(page, found.at, 2);
  return (await selectionNow(page)) ?? [];
}

function typeProblems(roster: Roster, clicked: number, similar: number[]): string[] {
  const wanted = defOf(roster, clicked);
  const foreign = similar.filter(
    (id) => defOf(roster, id) !== wanted || roster.owner[roster.id.indexOf(id)] !== 0,
  );
  if (!similar.includes(clicked)) return ["double click lost the clicked unit"];
  return foreign.length > 0
    ? [`double click took units of another type: ${foreign.join(",")}`]
    : [];
}

async function doubleClickProblems(page: Cdp): Promise<string[]> {
  const roster = await evaluate<Roster>(page, "window.__latest");
  if (!roster) return ["no unit roster reached the page"];
  let clickedAny = false;
  for await (const found of singleUnits(page)) {
    clickedAny = true;
    const similar = await doubleClickedFrom(page, found);
    if (similar.length > found.ids.length) return typeProblems(roster, found.ids[0], similar);
  }
  return clickedAny
    ? ["double click did not select more than the single click"]
    : ["no single unit could be clicked near the centre of the view"];
}

const INJECT_DEATH = (id: number): string => `(() => {
  const worker = window.__simWorkers[0];
  const event = { type: "unitDied", id: ${String(id)}, owner: 0, x: 0, y: 0 };
  const data = { ...window.__lastMessage, events: [event] };
  worker.dispatchEvent(new MessageEvent("message", { data }));
})()`;

async function reusedIdProblems(page: Cdp): Promise<string[]> {
  await boxSelect(page);
  const before = await selectionNow(page);
  if (!before || before.length < 2)
    return ["box select found fewer than two units to check id reuse"];
  await page.send("Runtime.evaluate", { expression: INJECT_DEATH(before[0]) });
  await sleep(SETTLE_MS);
  const after = await selectionNow(page);
  const expected = before.slice(1).join();
  return after?.join() === expected
    ? []
    : ["a unit that died and whose id was reused stayed selected"];
}

async function lastBuiltProblems(page: Cdp): Promise<string[]> {
  await click(page, EMPTY_SPOT);
  const before = (await stops(page)).length;
  await key(page, "KeyL", 76);
  await key(page, "KeyX", KEY_X);
  const alert = await evaluate<string | null>(
    page,
    `document.querySelector('#ui [role="alert"]')?.textContent ?? null`,
  );
  if (typeof alert === "string") return [`L raised an error screen: ${alert}`];
  const quiet = (await stops(page)).length === before;
  return quiet ? [] : ["L with nothing built selected a unit"];
}

export async function groupsProblems(page: Cdp): Promise<string[]> {
  await page.send("Runtime.evaluate", { expression: RECORD_POSTS });
  await sleep(SETTLE_MS);
  await pauseSim(page);
  await boxSelect(page);
  const everyone = await selectionNow(page);
  if (!everyone || everyone.length === 0) return ["box select found no own unit to control"];
  return [
    ...(await groupProblems(page, everyone)),
    ...(await centreProblems(page)),
    ...(await doubleClickProblems(page)),
    ...(await lastBuiltProblems(page)),
    ...(await reusedIdProblems(page)),
  ];
}
