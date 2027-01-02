import { WORST_SELECTION } from "./worstSelection.ts";
import { TOP_REGION_PROBE } from "./topRegion.ts";

const SHORT_QUEUE = 6;
const CROWDED_QUEUE = 15;
const TALL_VIEWPORT = 700;
export const PROBE_LAYOUT = `(async () => {
  const queue = document.querySelector(".ui-hud-queue");
  const hud = document.querySelector(".ui-hud");
  const menus = [...document.querySelectorAll(".ui-side-top > .ui-production")];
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
  const structurePanel = document.querySelector(".ui-structure");
  const structureWasHidden = structurePanel ? structurePanel.hidden : true;
  if (structurePanel) structurePanel.hidden = true;
  const selection = document.querySelector(".ui-selection");
  if (selection) selection.hidden = true;
  const wasHidden = queue.hidden;
  queue.hidden = true;
  await Promise.resolve();
  const remSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const slotTop = document.querySelector(".ui-side-slot").getBoundingClientRect().top;
  const roomBelow = slotTop - lastMenu.getBoundingClientRect().bottom;
  const roomyListsScroll = menus.filter(
    (panel) => roomBelow > remSize && panel.scrollHeight > panel.clientHeight + 1,
  ).length;
  const overflowWithoutCue = menus.filter(
    (panel) => panel.scrollHeight > panel.clientHeight + 1 && !panel.hasAttribute("data-more-below"),
  ).length;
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
  const selectionLines = selection ? [...selection.children] : [];
  if (selection) {
    selection.hidden = false;
    selection.replaceChildren(...${JSON.stringify(WORST_SELECTION)}.map((text) => {
      const line = document.createElement("p");
      line.className = "ui-selection-line";
      line.textContent = text;
      return line;
    }));
  }
  const rowsOf = crowd(${String(CROWDED_QUEUE)});
  await Promise.resolve();
  const selectionClips = selection && selection.scrollHeight > selection.clientHeight + 1
    ? ["the selection panel clips its lines"]
    : [];
  const topRegion = [...${TOP_REGION_PROBE}, ...selectionClips];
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
      [...panel.querySelectorAll(".ui-production-item")].filter((node) => inside(node, panel)).length < (innerHeight < 520 ? 1 : 2),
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
    topRegion,
    roomyListsScroll,
    selectionMissing: !selection,
    resourcesClipped: ["glint", "available"].some((name) => {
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
  if (structurePanel) structurePanel.hidden = structureWasHidden;
  if (selection) {
    selection.replaceChildren(...selectionLines);
    selection.hidden = true;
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
