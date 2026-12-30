import { element, setHidden, setText, type Dispose } from "./dom";
import { syncKeyedRows } from "./keyedRows";
import { percentText } from "./percent";
import { showPower } from "./powerReadout";
import { queueRowSpec, type QueueRow, type QueueRowView } from "./queueRows";
import { attachScrollCue } from "./scrollCue";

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
  notify(message: string): void;
  hint(message: string): void;
  dispose: Dispose;
}

function queueText(entry: HudQueueView): string {
  if (entry.ready) return `${entry.name} ready`;
  return `${entry.name} ${percentText(entry.progress)}`;
}

function queueRowOf(entry: HudQueueView): QueueRowView {
  return { id: entry.id, label: queueText(entry), cancelLabel: `Cancel ${entry.name}` };
}

export function mountHudPanel(root: HTMLElement, onCancel: (id: number) => void): HudPanel {
  const panel = element("section", "ui-hud");
  panel.setAttribute("aria-label", "Battle status");
  panel.hidden = true;
  const glint = element("p", "ui-hud-glint");
  const available = element("p", "ui-hud-available");
  const power = element("p", "ui-power");
  const queue = element("ul", "ui-hud-queue");
  const notice = element("p", "ui-hud-notice");
  notice.setAttribute("role", "status");
  notice.hidden = true;
  const hint = element("p", "ui-hud-hint");
  hint.setAttribute("role", "status");
  hint.hidden = true;
  const rows = new Map<number, QueueRow>();
  const spec = queueRowSpec(onCancel);
  panel.append(glint, available, power, queue, notice, hint);
  root.append(panel);
  const cue = attachScrollCue(queue);
  return {
    update(view) {
      setHidden(panel, false);
      setText(glint, `Glint ${String(view.supplies)}`);
      setText(available, `Available ${String(view.supplies - view.committed)}`);
      showPower(power, view);
      syncKeyedRows(queue, rows, view.queue.map(queueRowOf), spec);
      setHidden(queue, view.queue.length === 0);
      cue.refresh();
    },
    notify(message) {
      setText(notice, message);
      setHidden(notice, message === "");
    },
    hint(message) {
      setText(hint, message);
      setHidden(hint, message === "");
    },
    dispose() {
      cue.dispose();
      panel.remove();
    },
  };
}
