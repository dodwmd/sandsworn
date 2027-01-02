import type { Cdp } from "./cdp.ts";
import { PROBE_LAYOUT } from "./layoutProbe.ts";
import { PROBE_STRUCTURE_LAYOUT } from "./structureLayoutProbe.ts";
interface Probe {
  topRegion: string[];
  roomyListsScroll: number;
  missing?: boolean;
  selectionMissing: boolean;
  resourcesClipped: boolean;
  selectionOutside: boolean;
  coveredCancels: number;
  coveredItems: number;
  items: number;
  overflowWithoutCue: number;
  shortQueueScrolls: boolean;
  queueCueMissing: boolean;
  lastCancelUnreachable: boolean;
  queueOutsideHud: boolean;
  hudPastColumn: boolean;
  listsTooShort: number;
  clippedLabels: number;
  smallCancels: number;
  helpCloseOutside: boolean;
  helpCloseCovered: boolean;
  itemsOutsideMenu: number;
  gapPoint: Point;
  belowPoint: Point;
  structuresPoint: Point;
  crowdedGapHitsCanvas: boolean;
  crowdedBelowHitsCanvas: boolean;
  gapHitsCanvas: boolean;
  belowHitsCanvas: boolean;
  outsideColumn: number;
  columnTooLow: boolean;
  toggleCovered: boolean;
  toggleInColumn: boolean;
}

function problemsOf(probe: Probe): string[] {
  const found: [boolean, string][] = [
    [
      probe.roomyListsScroll > 0,
      `${String(probe.roomyListsScroll)} menus scroll although the column has free space below`,
    ],
    [probe.selectionMissing, "the battle mounted no selection panel"],
    [
      probe.resourcesClipped,
      "a resource line is clipped out of the HUD with a unit selected and a full queue",
    ],
    [probe.selectionOutside, "the selection panel spills out of the right column"],
    [probe.coveredCancels > 0, `${String(probe.coveredCancels)} cancel buttons are covered`],
    [probe.overflowWithoutCue > 0, "a scrolling menu shows no more-below cue at rest"],
    [probe.shortQueueScrolls, "a six entry HUD queue scrolls instead of showing every row"],
    [probe.queueCueMissing, "a scrolling HUD queue shows no more-below cue"],
    [probe.lastCancelUnreachable, "the last cancel button of a full queue cannot be reached"],
    [probe.queueOutsideHud, "the HUD queue spills out of the HUD"],
    [probe.hudPastColumn, "the HUD grows past the bottom of the right column"],
    [
      probe.listsTooShort > 0,
      `${String(probe.listsTooShort)} menus show fewer than two rows beside a full queue`,
    ],
    [probe.clippedLabels > 0, `${String(probe.clippedLabels)} queue labels are clipped`],
    [probe.smallCancels > 0, `${String(probe.smallCancels)} cancel buttons are too small to hit`],
    [probe.helpCloseOutside, "the help Close button is outside the viewport"],
    [probe.helpCloseCovered, "the help Close button is covered"],
    [probe.items === 0, "the production menu lists no units"],
    [probe.coveredItems > 0, `${String(probe.coveredItems)} production buttons are covered`],
    [
      probe.itemsOutsideMenu > 0,
      `${String(probe.itemsOutsideMenu)} production buttons spill out of the menu box`,
    ],
    [
      !probe.gapHitsCanvas || !probe.crowdedGapHitsCanvas,
      "the gap between the HUD and the menu does not reach the battlefield",
    ],
    [
      !probe.belowHitsCanvas || !probe.crowdedBelowHitsCanvas,
      "the space below the last menu does not reach the battlefield",
    ],
    [probe.outsideColumn > 0, "the HUD or a menu spills out of the right column"],
    [probe.columnTooLow, "the right column reaches the help toggle corner"],
    [probe.toggleCovered, "the help toggle is not topmost"],
    [probe.toggleInColumn, "the help toggle intersects the right column"],
  ];
  return [...found.filter(([bad]) => bad).map(([, message]) => message), ...probe.topRegion];
}

interface Point {
  x: number;
  y: number;
}

const NEXT_FRAMES = `new Promise((done) => {
  requestAnimationFrame(() => {
    requestAnimationFrame(done);
  });
})`;

const VIEWPORTS = [
  { width: 1280, height: 434 },
  { width: 1280, height: 720 },
  { width: 1280, height: 577 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 800, height: 600 },
];

const RECORD_PRESS_TARGET = `(() => {
  window.__pressTarget = null;
  document.addEventListener("pointerdown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    window.__pressTarget = target && target.closest(".ui-structures") ? "ui-structures" : target && target.id;
  }, { capture: true, once: true });
})()`;

async function pressTarget(page: Cdp, point: Point): Promise<unknown> {
  await page.send("Runtime.evaluate", { expression: RECORD_PRESS_TARGET });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await page.send("Input.dispatchMouseEvent", {
      type,
      x: point.x,
      y: point.y,
      button: "left",
      clickCount: 1,
    });
  }
  const reply = await page.send("Runtime.evaluate", {
    expression: "window.__pressTarget",
    returnByValue: true,
  });
  return (reply.result as { value?: unknown } | undefined)?.value;
}

async function pressProblems(page: Cdp, probe: Probe): Promise<string[]> {
  const spots: [string, Point][] = [
    ["gap between the HUD and the menu", probe.gapPoint],
    ["space below the last menu", probe.belowPoint],
  ];
  const problems: string[] = [];
  for (const [name, point] of spots) {
    if ((await pressTarget(page, point)) !== "game")
      problems.push(`a mouse press on the ${name} does not reach the battlefield`);
  }
  if ((await pressTarget(page, probe.structuresPoint)) !== "ui-structures") {
    problems.push("a mouse press on the Structures panel falls through to the battlefield");
  }
  return problems;
}

async function probeViewport(page: Cdp): Promise<string[]> {
  const reply = await page.send("Runtime.evaluate", {
    expression: PROBE_LAYOUT,
    returnByValue: true,
    awaitPromise: true,
  });
  const probe = (reply.result as { value?: Probe } | undefined)?.value;
  if (!probe || probe.missing) return ["the battle mounted no HUD, production menu or help toggle"];
  return [...problemsOf(probe), ...(await pressProblems(page, probe))];
}

async function resize(page: Cdp, width: number, height: number): Promise<void> {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.send("Runtime.evaluate", { expression: NEXT_FRAMES, awaitPromise: true });
}

const STRUCTURE_VIEWPORTS = [
  { width: 1280, height: 434 },
  { width: 1280, height: 577 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

async function structureProblemsAt(
  page: Cdp,
  viewport: { width: number; height: number },
): Promise<string[]> {
  await resize(page, viewport.width, viewport.height);
  const reply = await page.send("Runtime.evaluate", {
    expression: PROBE_STRUCTURE_LAYOUT,
    returnByValue: true,
    awaitPromise: true,
  });
  const found = (reply.result as { value?: string[] } | undefined)?.value ?? ["no structure probe"];
  const label = `${String(viewport.width)}x${String(viewport.height)}`;
  return found.map((problem) => `${label} with a producer selected: ${problem}`);
}

async function structureProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const viewport of STRUCTURE_VIEWPORTS)
    problems.push(...(await structureProblemsAt(page, viewport)));
  return problems;
}

export async function layoutProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height } of VIEWPORTS) {
    await resize(page, width, height);
    const label = `${String(width)}x${String(height)}`;
    for (const problem of await probeViewport(page)) problems.push(`${label}: ${problem}`);
  }
  problems.push(...(await structureProblems(page)));
  await page.send("Emulation.clearDeviceMetricsOverride");
  return problems;
}
