export const PROBE_STRUCTURE_LAYOUT = `(async () => {
  const panel = document.querySelector(".ui-structure");
  const hud = document.querySelector(".ui-hud");
  const side = document.querySelector(".ui-side");
  const queue = document.querySelector(".ui-hud-queue");
  if (!panel || !hud || !side || !queue) return ["the battle mounted no structure panel"];
  const lines = panel.querySelector(".ui-structure-lines");
  const sell = panel.querySelector("button");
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
  const row = document.createElement("li");
  row.className = "ui-hud-entry";
  const label = document.createElement("span");
  label.className = "ui-hud-entry-label";
  label.textContent = "Power Plant 40%";
  const cancel = document.createElement("button");
  cancel.className = "ui-hud-cancel";
  row.append(label, cancel);
  addTo(queue, row);
  const saved = { hidden: panel.hidden, queueHidden: queue.hidden, text: sell.textContent, off: sell.disabled };
  queue.hidden = false;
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
  const lastStatusLine = [...hud.querySelectorAll("p:not([hidden])")].at(-1);
  const hudBox = hud.getBoundingClientRect();
  const lineBox = lastStatusLine && lastStatusLine.getBoundingClientRect();
  if (lineBox && lineBox.bottom > hudBox.bottom) problems.push("the Battle status loses lines");
  if (!visible(cancel)) problems.push("the queue cancel button cannot be reached");
  const cancelBox = cancel.getBoundingClientRect();
  if (cancelBox.bottom > hud.getBoundingClientRect().bottom) problems.push("the queue row spills out of the Battle status");
  if (!visible(panel)) problems.push("the structure panel cannot be reached");
  panel.hidden = saved.hidden;
  queue.hidden = saved.queueHidden;
  sell.textContent = saved.text;
  sell.disabled = saved.off;
  added.forEach((node) => node.remove());
  side.scrollTop = 0;
  return problems;
})()`;
