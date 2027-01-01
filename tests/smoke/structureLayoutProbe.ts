import { TOP_REGION_PROBE } from "./topRegion.ts";

export const PROBE_STRUCTURE_LAYOUT = `(async () => {
  const panel = document.querySelector(".ui-structure");
  const hud = document.querySelector(".ui-hud");
  const side = document.querySelector(".ui-side");
  const queue = document.querySelector(".ui-hud-queue");
  if (!panel || !hud || !side || !queue) return ["the battle mounted no structure panel"];
  const lines = panel.querySelector(".ui-structure-lines");
  const sell = panel.querySelector(".ui-structure-sell");
  const clearRally = panel.querySelector(".ui-structure-rally-clear");
  if (!clearRally) return ["the structure panel mounted no Clear rally button"];
  const added = [];
  const addTo = (parent, node) => {
    parent.append(node);
    added.push(node);
  };
  for (let n = lines.children.length; n < 3; n++) {
    const line = document.createElement("p");
    line.className = "ui-selection-line";
    line.textContent = "Probe line";
    addTo(lines, line);
  }
  const queueRows = [];
  for (let n = 0; n < 15; n++) {
    const row = document.createElement("li");
    row.className = "ui-hud-entry";
    const label = document.createElement("span");
    label.className = "ui-hud-entry-label";
    label.textContent = "Power Plant 40%";
    const rowCancel = document.createElement("button");
    rowCancel.className = "ui-hud-cancel";
    row.append(label, rowCancel);
    addTo(queue, row);
    queueRows.push(rowCancel);
  }
  const cancel = queueRows[0];
  const unitsBox = panel.querySelector(".ui-structure-units");
  const unitsMenu = unitsBox && unitsBox.querySelector(".ui-production");
  const unitsQueue = panel.querySelector(".ui-structure-queue");
  if (!unitsMenu || !unitsQueue) return ["the structure panel mounted no unit list or queue"];
  const unitButtons = [];
  for (let n = 0; n < 5; n++) {
    const unit = document.createElement("button");
    unit.className = "ui-production-item";
    const unitLabel = document.createElement("span");
    unitLabel.className = "ui-production-label";
    unitLabel.textContent = "Medium Tank (600)";
    const unitStatus = document.createElement("span");
    unitStatus.className = "ui-production-status";
    unitStatus.textContent = "x5 100%";
    const unitReason = document.createElement("span");
    unitReason.className = "ui-production-reason";
    unitReason.textContent = "Not enough glint";
    unit.append(unitLabel, unitStatus, unitReason);
    addTo(unitsMenu, unit);
    unitButtons.push(unit);
  }
  const queueCancels = [];
  for (let n = 0; n < 5; n++) {
    const entry = document.createElement("li");
    entry.className = "ui-hud-entry";
    const entryLabel = document.createElement("span");
    entryLabel.className = "ui-hud-entry-label";
    entryLabel.textContent = "Medium Tank 100%";
    const entryCancel = document.createElement("button");
    entryCancel.className = "ui-hud-cancel";
    entryCancel.textContent = "x";
    entry.append(entryLabel, entryCancel);
    addTo(unitsQueue, entry);
    queueCancels.push(entryCancel);
  }
  const saved = {
    unitsHidden: unitsBox.hidden,
    menuHidden: unitsMenu.hidden,
    clearHidden: clearRally.hidden, queueListHidden: unitsQueue.hidden, hidden: panel.hidden, queueHidden: queue.hidden, text: sell.textContent, off: sell.disabled };
  queue.hidden = false;
  unitsBox.hidden = false;
  unitsMenu.hidden = false;
  unitsQueue.hidden = false;
  clearRally.hidden = false;
  const slot = panel.closest(".ui-side-slot");
  const askedUnits = slot.style.getPropertyValue("--slot-units");
  const askedQueue = slot.style.getPropertyValue("--slot-queue");
  slot.style.setProperty("--slot-units", "5");
  slot.style.setProperty("--slot-queue", "5");
  panel.hidden = false;
  sell.textContent = "Keep at least one structure";
  sell.disabled = true;
  await Promise.resolve();
  const visible = (node) => {
    node.scrollIntoView({ block: "nearest" });
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= 0 && box.bottom <= innerHeight && hit !== null && node.contains(hit);
  };
  const problems = [];
  const lastStatusLine = [...hud.querySelectorAll("p:not([hidden]):not(.ui-hud-hint):not(.ui-hud-notice)")].at(-1);
  const hudBox = hud.getBoundingClientRect();
  const lineBox = lastStatusLine && lastStatusLine.getBoundingClientRect();
  if (lineBox && lineBox.bottom > hudBox.bottom) problems.push("the Battle status loses lines ");
  if (lineBox && lineBox.bottom > innerHeight) problems.push("the Battle status runs below the screen");
  if (!visible(cancel)) problems.push("the queue cancel button cannot be reached");
  const cancelBox = cancel.getBoundingClientRect();
  if (cancelBox.bottom > hud.getBoundingClientRect().bottom) problems.push("the queue row spills out of the Battle status");
  if (!visible(lines)) problems.push("the structure panel name and health cannot be reached");
  if (!unitButtons.every(visible)) problems.push("a unit button of a producer cannot be reached");
  if (!queueCancels.every(visible)) problems.push("a producer queue cancel button cannot be reached");
  if (!visible(clearRally)) problems.push("the Clear rally button cannot be reached below a full producer panel");
  if (!visible(sell)) problems.push("the Sell button cannot be reached below a full producer panel");
  const panelBox = panel.getBoundingClientRect();
  const unitsOutside = unitButtons.filter((node) => {
    const box = node.getBoundingClientRect();
    return box.left < panelBox.left || box.right > panelBox.right;
  });
  if (unitsOutside.length > 0) problems.push("a unit button spills sideways out of the panel");
  problems.push(...${TOP_REGION_PROBE});
  panel.hidden = saved.hidden;
  unitsBox.hidden = saved.unitsHidden;
  unitsMenu.hidden = saved.menuHidden;
  unitsQueue.hidden = saved.queueListHidden;
  clearRally.hidden = saved.clearHidden;
  queue.hidden = saved.queueHidden;
  slot.style.setProperty("--slot-units", askedUnits);
  slot.style.setProperty("--slot-queue", askedQueue);
  sell.textContent = saved.text;
  sell.disabled = saved.off;
  added.forEach((node) => node.remove());
  panel.scrollTop = 0;
  return problems;
})()`;
