export const PROBE_STRUCTURE_LAYOUT = `(async () => {
  const panel = document.querySelector(".ui-structure");
  const hud = document.querySelector(".ui-hud");
  const side = document.querySelector(".ui-side");
  const queue = document.querySelector(".ui-hud-queue");
  const menus = [...document.querySelectorAll(".ui-production")];
  if (!panel || !hud || !side || !queue || menus.length === 0) return ["the battle mounted no structure panel"];
  const lines = panel.querySelector(".ui-structure-lines");
  const added = [];
  for (let n = lines.children.length; n < 2; n++) {
    const line = document.createElement("p");
    line.className = "ui-selection-line";
    lines.append(line);
    added.push(line);
  }
  const wasHidden = panel.hidden;
  const queueWasHidden = queue.hidden;
  queue.hidden = true;
  panel.hidden = false;
  await Promise.resolve();
  const inside = (inner, outer) => {
    const a = inner.getBoundingClientRect();
    const b = outer.getBoundingClientRect();
    return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 && a.left >= b.left && a.right <= b.right;
  };
  const problems = [];
  const lastStatusLine = [...hud.querySelectorAll("p:not([hidden])")].at(-1);
  if (hud.scrollHeight > hud.clientHeight + 1 || (lastStatusLine && !inside(lastStatusLine, hud)))
    problems.push("the Battle status loses lines");
  if (!inside(panel, side)) problems.push("the structure panel spills out of the right column");
  if (menus.some((menu) => !inside(menu, side))) problems.push("a menu spills out of the right column");
  if (menus.some((menu) => menu.getBoundingClientRect().height < 60)) problems.push("a menu is squeezed away");
  panel.hidden = wasHidden;
  queue.hidden = queueWasHidden;
  added.forEach((line) => line.remove());
  return problems;
})()`;
