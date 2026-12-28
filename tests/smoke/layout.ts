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
  const items = [...menu.querySelectorAll(".ui-production-item")];
  const sideBox = side.getBoundingClientRect();
  const toggleBox = toggle.getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const result = {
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
  return result;
})()`;

interface Probe {
  missing?: boolean;
  coveredCancels: number;
  coveredItems: number;
  items: number;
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
    [probe.outsideColumn > 0, "the HUD or the production menu spills out of the right column"],
    [probe.columnTooLow, "the right column reaches the help toggle corner"],
    [probe.toggleCovered, "the help toggle is not topmost"],
    [probe.toggleInColumn, "the help toggle intersects the right column"],
  ];
  return found.filter(([bad]) => bad).map(([, message]) => message);
}

export async function layoutProblems(page: Cdp): Promise<string[]> {
  const reply = await page.send("Runtime.evaluate", {
    expression: PROBE_LAYOUT,
    returnByValue: true,
  });
  const probe = (reply.result as { value?: Probe } | undefined)?.value;
  if (!probe || probe.missing) return ["the battle mounted no HUD, production menu or help toggle"];
  return problemsOf(probe);
}
