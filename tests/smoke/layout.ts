import type { Cdp } from "./cdp.ts";

const SHORT_QUEUE = 6;
const CROWDED_QUEUE = 15;
const TALL_VIEWPORT = 700;
const PROBE_LAYOUT = `(async () => {
  const queue = document.querySelector(".ui-hud-queue");
  const hud = document.querySelector(".ui-hud");
  const menus = [...document.querySelectorAll(".ui-production")];
  const menu = menus[0];
  const lastMenu = menus[menus.length - 1];
  const structures = document.querySelector(".ui-structures");
  const side = document.querySelector(".ui-side");
  const toggle = document.querySelector(".ui-help-toggle");
  if (!queue || !hud || !menu || !structures || !side || !toggle) return { missing: true };
  const topmost = (node) => {
    node.scrollIntoView({ block: "nearest" });
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit !== null && node.contains(hit);
  };
  const inside = (inner, outer) => {
    const a = inner.getBoundingClientRect();
    const b = outer.getBoundingClientRect();
    return a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right;
  };
  const selection = document.querySelector(".ui-selection");
  const selectionWasHidden = selection ? selection.hidden : true;
  const selectionLines = selection ? [...selection.children] : [];
  if (selection) {
    selection.hidden = false;
    while (selection.children.length < 4) {
      const line = document.createElement("p");
      line.className = "ui-selection-line";
      line.textContent = "Probe line";
      selection.append(line);
    }
  }
  const overflowWithoutCue = menus.filter(
    (panel) => panel.scrollHeight > panel.clientHeight + 1 && !panel.hasAttribute("data-more-below"),
  ).length;
  const wasHidden = queue.hidden;
  queue.hidden = false;
  const crowd = (count) => {
    const rows = [];
    for (let n = 0; n < count; n++) {
      const row = document.createElement("li");
      row.className = "ui-hud-entry";
      const cancel = document.createElement("button");
      cancel.className = "ui-hud-cancel";
      const label = document.createElement("span");
      label.className = "ui-hud-entry-label";
      label.textContent = "Glint Harvester 100%";
      row.append(label, cancel);
      queue.append(row);
      rows.push(row);
    }
    return rows;
  };
  const shortRows = crowd(${String(SHORT_QUEUE)});
  const shortQueueScrolls = innerHeight >= ${String(TALL_VIEWPORT)} && queue.scrollHeight > queue.clientHeight + 1;
  shortRows.forEach((row) => row.remove());
  const rowsOf = crowd(${String(CROWDED_QUEUE)});
  await Promise.resolve();
  const cancels = rowsOf.map((row) => row.querySelector(".ui-hud-cancel"));
  const labels = rowsOf.map((row) => row.querySelector(".ui-hud-entry-label"));
  const queueOverflows = queue.scrollHeight > queue.clientHeight + 1;
  const queueCueMissing = queueOverflows && !queue.hasAttribute("data-more-below");
  queue.scrollTop = queue.scrollHeight;
  const lastCancel = cancels[cancels.length - 1];
  const lastBox = lastCancel.getBoundingClientRect();
  const lastCancelUnreachable =
    lastBox.top < 0 || lastBox.bottom > innerHeight || !inside(lastCancel, hud) || !topmost(lastCancel);
  queue.scrollTop = 0;
  const canvas = document.querySelector("#game");
  const items = menus.flatMap((panel) => [...panel.querySelectorAll(".ui-production-item")]);
  const sideBox = side.getBoundingClientRect();
  const toggleBox = toggle.getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const itemsOutsideMenu = items.filter((node) => {
    node.scrollIntoView({ block: "nearest" });
    return !menus.some((panel) => inside(node, panel));
  }).length;
  menus.forEach((panel) => {
    panel.scrollTop = 0;
  });
  const spots = () => {
    const hudBox = hud.getBoundingClientRect();
    const menuBox = menu.getBoundingClientRect();
    const lastBox = lastMenu.getBoundingClientRect();
    const structuresBox = structures.getBoundingClientRect();
    const columnX = sideBox.left + sideBox.width / 2;
    return {
      gap: { x: columnX, y: (hudBox.bottom + menuBox.top) / 2 },
      below: { x: columnX, y: lastBox.bottom + rem / 4 },
      structures: { x: structuresBox.left + 3, y: structuresBox.top + structuresBox.height / 2 },
    };
  };
  const queueOutsideHud = !inside(queue, hud);
  const hudPastColumn = hud.getBoundingClientRect().bottom > sideBox.bottom + 1;
  const listsTooShort = menus.filter(
    (panel) =>
      [...panel.querySelectorAll(".ui-production-item")].filter((node) => inside(node, panel)).length < 2,
  ).length;
  const clippedLabels = labels.filter((node) => node.scrollWidth > node.clientWidth).length;
  const smallCancels = cancels.filter((node) => {
    const box = node.getBoundingClientRect();
    return box.width < 1.75 * rem || box.height < 1.75 * rem;
  }).length;
  const help = document.querySelector(".ui-help");
  const helpWasHidden = help ? help.hidden : true;
  if (help) help.hidden = false;
  const helpClose = help ? help.querySelector(".ui-help-close") : null;
  const closeBox = helpClose ? helpClose.getBoundingClientRect() : null;
  const helpCloseOutside =
    !closeBox || closeBox.top < 0 || closeBox.bottom > innerHeight || closeBox.right > innerWidth;
  const helpCloseCovered = helpClose ? !topmost(helpClose) : true;
  if (help) help.hidden = helpWasHidden;
  const reaches = (point) => document.elementFromPoint(point.x, point.y) === canvas;
  const crowded = spots();
  const result = {
    selectionMissing: !selection,
    resourcesClipped: ["glint", "available", "power"].some((name) => {
      const line = hud.querySelector(".ui-hud-" + name + ", .ui-" + name);
      return line !== null && !inside(line, hud);
    }),
    selectionOutside: selection ? !inside(selection, side) : true,
    itemsOutsideMenu,
    crowdedGapHitsCanvas: reaches(crowded.gap),
    crowdedBelowHitsCanvas: reaches(crowded.below),
    coveredCancels: cancels.filter((node) => !topmost(node)).length,
    coveredItems: items.filter((node) => !topmost(node)).length,
    items: items.length,
    overflowWithoutCue,
    shortQueueScrolls,
    queueCueMissing,
    lastCancelUnreachable,
    queueOutsideHud,
    hudPastColumn,
    listsTooShort,
    clippedLabels,
    smallCancels,
    helpCloseOutside,
    helpCloseCovered,
    outsideColumn: [hud, ...menus].filter((node) => !inside(node, side)).length,
    columnTooLow: sideBox.bottom > innerHeight - 4 * rem,
    toggleCovered: !topmost(toggle),
    toggleInColumn:
      toggleBox.left < sideBox.right &&
      toggleBox.right > sideBox.left &&
      toggleBox.top < sideBox.bottom &&
      toggleBox.bottom > sideBox.top,
  };
  rowsOf.forEach((row) => row.remove());
  queue.hidden = wasHidden;
  if (selection) {
    [...selection.children].filter((line) => !selectionLines.includes(line)).forEach((line) => line.remove());
    selection.hidden = selectionWasHidden;
  }
  menus.forEach((panel) => {
    panel.scrollTop = 0;
  });
  const resting = spots();
  return {
    ...result,
    gapPoint: resting.gap,
    belowPoint: resting.below,
    structuresPoint: resting.structures,
    gapHitsCanvas: reaches(resting.gap),
    belowHitsCanvas: reaches(resting.below),
  };
})()`;

interface Probe {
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
  return found.filter(([bad]) => bad).map(([, message]) => message);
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

export async function layoutProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  for (const { width, height } of VIEWPORTS) {
    await resize(page, width, height);
    const label = `${String(width)}x${String(height)}`;
    for (const problem of await probeViewport(page)) problems.push(`${label}: ${problem}`);
  }
  await page.send("Emulation.clearDeviceMetricsOverride");
  return problems;
}
