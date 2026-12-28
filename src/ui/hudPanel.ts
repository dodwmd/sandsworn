import { element, type Dispose } from "./dom";

export interface HudQueueView {
  readonly id: number;
  readonly name: string;
  readonly progress: number;
  readonly ready: boolean;
}

export interface HudView {
  readonly supplies: number;
  readonly committed: number;
  readonly powerProduced: number;
  readonly powerUsed: number;
  readonly queue: readonly HudQueueView[];
}

export interface HudPanel {
  update(view: HudView): void;
  dispose: Dispose;
}

const PERCENT = 100;

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function queueText(entry: HudQueueView): string {
  if (entry.ready) return `${entry.name} ready`;
  return `${entry.name} ${String(Math.floor(entry.progress * PERCENT))}%`;
}

function powerText(view: HudView, low: boolean): string {
  const text = `Power ${String(view.powerUsed)} / ${String(view.powerProduced)}`;
  return low ? `${text} (low)` : text;
}

function syncQueue(list: HTMLElement, rows: Map<number, HTMLElement>, queue: HudQueueView[]): void {
  const live = new Set(queue.map((entry) => entry.id));
  for (const [id, row] of rows) {
    if (live.has(id)) continue;
    row.remove();
    rows.delete(id);
  }
  queue.forEach((entry, index) => {
    const row = rows.get(entry.id) ?? element("li", "ui-hud-entry");
    rows.set(entry.id, row);
    setText(row, queueText(entry));
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
  });
}

export function mountHudPanel(root: HTMLElement): HudPanel {
  const panel = element("section", "ui-hud");
  panel.setAttribute("aria-label", "Battle status");
  const glint = element("p", "ui-hud-glint");
  const available = element("p", "ui-hud-available");
  const power = element("p", "ui-power");
  const queue = element("ul", "ui-hud-queue");
  const rows = new Map<number, HTMLElement>();
  panel.append(glint, available, power, queue);
  root.append(panel);
  return {
    update(view) {
      setText(glint, `Glint ${String(view.supplies)}`);
      setText(available, `Available ${String(view.supplies - view.committed)}`);
      const low = view.powerUsed > view.powerProduced;
      setText(power, powerText(view, low));
      power.classList.toggle("ui-low-power", low);
      syncQueue(queue, rows, [...view.queue]);
    },
    dispose() {
      panel.remove();
    },
  };
}
