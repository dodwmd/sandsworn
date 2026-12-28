import type { Cdp } from "./cdp.ts";

const FULL_QUEUE = 6;
const PROBE_CANCEL_BUTTONS = `(() => {
  const queue = document.querySelector(".ui-hud-queue");
  const hud = document.querySelector(".ui-hud");
  const menu = document.querySelector(".ui-production");
  if (!queue || !hud || !menu) return { missing: true };
  const wasHidden = queue.hidden;
  queue.hidden = false;
  const rows = [];
  for (let n = 0; n < ${String(FULL_QUEUE)}; n++) {
    const row = document.createElement("li");
    row.className = "ui-hud-entry";
    const cancel = document.createElement("button");
    cancel.className = "ui-hud-cancel";
    row.append(document.createTextNode("Probe"), cancel);
    queue.append(row);
    rows.push(cancel);
  }
  const covered = rows.filter((cancel) => {
    cancel.scrollIntoView({ block: "nearest" });
    const box = cancel.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top !== cancel;
  }).length;
  const a = hud.getBoundingClientRect();
  const b = menu.getBoundingClientRect();
  const overlap = a.bottom > b.top && a.top < b.bottom;
  for (const cancel of rows) cancel.parentElement.remove();
  queue.hidden = wasHidden;
  hud.scrollTop = 0;
  return { covered, overlap };
})()`;

interface Probe {
  missing?: boolean;
  covered?: number;
  overlap?: boolean;
}

export async function layoutProblems(page: Cdp): Promise<string[]> {
  const reply = await page.send("Runtime.evaluate", {
    expression: PROBE_CANCEL_BUTTONS,
    returnByValue: true,
  });
  const probe = (reply.result as { value?: Probe } | undefined)?.value;
  if (!probe || probe.missing) return ["the battle mounted no HUD queue or production menu"];
  const problems: string[] = [];
  if (probe.overlap) problems.push("the HUD panel and the production menu overlap");
  if (probe.covered) {
    problems.push(`${String(probe.covered)} cancel buttons are covered at a full queue`);
  }
  return problems;
}
