import { element, setHidden, setText, type Dispose } from "./dom";
import { syncKeyedRows, type RowSpec } from "./keyedRows";
import { showPower } from "./powerReadout";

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

function queueText(entry: HudQueueView): string {
  if (entry.ready) return `${entry.name} ready`;
  return `${entry.name} ${String(Math.floor(entry.progress * PERCENT))}%`;
}

const queueRows: RowSpec<number, HudQueueView, HTMLElement> = {
  keyOf: (entry) => entry.id,
  create: () => element("li", "ui-hud-entry"),
  update: (row, entry) => {
    setText(row, queueText(entry));
  },
  nodeOf: (row) => row,
};

export function mountHudPanel(root: HTMLElement): HudPanel {
  const panel = element("section", "ui-hud");
  panel.setAttribute("aria-label", "Battle status");
  panel.hidden = true;
  const glint = element("p", "ui-hud-glint");
  const available = element("p", "ui-hud-available");
  const power = element("p", "ui-power");
  const queue = element("ul", "ui-hud-queue");
  const rows = new Map<number, HTMLElement>();
  panel.append(glint, available, power, queue);
  root.append(panel);
  return {
    update(view) {
      setHidden(panel, false);
      setText(glint, `Glint ${String(view.supplies)}`);
      setText(available, `Available ${String(view.supplies - view.committed)}`);
      showPower(power, view);
      syncKeyedRows(queue, rows, view.queue, queueRows);
      setHidden(queue, view.queue.length === 0);
    },
    dispose() {
      panel.remove();
    },
  };
}
