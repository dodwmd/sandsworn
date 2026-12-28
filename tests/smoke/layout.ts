import type { Cdp } from "./cdp.ts";

const FULL_QUEUE = 6;
const PROBE_LAYOUT = `(() => {
  const queue = document.querySelector(".ui-hud-queue");
  const hud = document.querySelector(".ui-hud");
  const menu = document.querySelector(".ui-production");
  const side = document.querySelector(".ui-side");
  const toggle = document.querySelector(".ui-help-toggle");
  if (!queue || !hud || !menu || !side || !toggle) return { missing: true };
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
  const wasHidden = queue.hidden;
  queue.hidden = false;
  const cancels = [];
  for (let n = 0; n < ${String(FULL_QUEUE)}; n++) {
    const row = document.createElement("li");
    row.className = "ui-hud-entry";
    const cancel = document.createElement("button");
    cancel.className = "ui-hud-cancel";
    row.append(document.createTextNode("Probe"), cancel);
    queue.append(row);
    cancels.push(cancel);
  }
  const canvas = document.querySelector("#game");
  const items = [...menu.querySelectorAll(".ui-production-item")];
  const sideBox = side.getBoundingClientRect();
  const toggleBox = toggle.getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const itemsOutsideMenu = items.filter((node) => {
    node.scrollIntoView({ block: "nearest" });
    return !inside(node, menu);
  }).length;
  menu.scrollTop = 0;
  const spots = () => {
    const hudBox = hud.getBoundingClientRect();
    const menuBox = menu.getBoundingClientRect();
    const columnX = sideBox.left + sideBox.width / 2;
    return {
      gap: { x: columnX, y: (hudBox.bottom + menuBox.top) / 2 },
      below: { x: columnX, y: menuBox.bottom + rem / 4 },
    };
  };
  const reaches = (point) => document.elementFromPoint(point.x, point.y) === canvas;
  const crowded = spots();
  const result = {
    itemsOutsideMenu,
    crowdedGapHitsCanvas: reaches(crowded.gap),
    crowdedBelowHitsCanvas: reaches(crowded.below),
    coveredCancels: cancels.filter((node) => !topmost(node)).length,
    coveredItems: items.filter((node) => !topmost(node)).length,
    items: items.length,
    outsideColumn: [hud, menu].filter((node) => !inside(node, side)).length,
    columnTooLow: sideBox.bottom > innerHeight - 4 * rem,
    toggleCovered: !topmost(toggle),
    toggleInColumn:
      toggleBox.left < sideBox.right &&
      toggleBox.right > sideBox.left &&
      toggleBox.top < sideBox.bottom &&
      toggleBox.bottom > sideBox.top,
  };
  for (const cancel of cancels) cancel.parentElement.remove();
  queue.hidden = wasHidden;
  hud.scrollTop = 0;
  menu.scrollTop = 0;
  const resting = spots();
  return {
    ...result,
    gapPoint: resting.gap,
    belowPoint: resting.below,
    gapHitsCanvas: reaches(resting.gap),
    belowHitsCanvas: reaches(resting.below),
  };
})()`;

interface Probe {
  missing?: boolean;
  coveredCancels: number;
  coveredItems: number;
  items: number;
  itemsOutsideMenu: number;
  gapPoint: Point;
  belowPoint: Point;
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
    [probe.coveredCancels > 0, `${String(probe.coveredCancels)} cancel buttons are covered`],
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
      "the space below the production menu does not reach the battlefield",
    ],
    [probe.outsideColumn > 0, "the HUD or the production menu spills out of the right column"],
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
    window.__pressTarget = event.target instanceof Element ? event.target.id : null;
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
    ["space below the production menu", probe.belowPoint],
  ];
  const problems: string[] = [];
  for (const [name, point] of spots) {
    if ((await pressTarget(page, point)) !== "game")
      problems.push(`a mouse press on the ${name} does not reach the battlefield`);
  }
  return problems;
}

async function probeViewport(page: Cdp): Promise<string[]> {
  const reply = await page.send("Runtime.evaluate", {
    expression: PROBE_LAYOUT,
    returnByValue: true,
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
