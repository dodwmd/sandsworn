import { button, element, setHidden, setText, type Dispose } from "./dom";
import { syncKeyedRows } from "./keyedRows";
import { mountProductionMenu, type ProductionItemView, type QueueHandler } from "./productionMenu";
import { queueRowSpec, type QueueRow, type QueueRowView } from "./queueRows";

export interface StructurePanelView {
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly units: readonly ProductionItemView[];
  readonly queue: readonly QueueRowView[];
  readonly refund: number;
  readonly sellBlocked?: string;
  readonly canRally?: boolean;
  readonly rally?: { readonly x: number; readonly y: number };
}

export interface StructurePanelActions {
  readonly onSell: () => void;
  readonly onClearRally: () => void;
  readonly onQueue: (unitId: string, clickDetail: number, shiftKey: boolean) => void;
  readonly onCancel: (itemId: number) => void;
}

export interface StructurePanel {
  update(view: StructurePanelView | undefined): void;
  focusUnits(): void;
  dispose: Dispose;
}

function rallyLines(view: StructurePanelView): string[] {
  if (view.canRally !== true) return [];
  return [view.rally ? `Rally: ${String(view.rally.x)},${String(view.rally.y)}` : "No rally"];
}

export function structureLines(view: StructurePanelView): string[] {
  return [view.name, `Health ${String(view.hp)} / ${String(view.maxHp)}`, ...rallyLines(view)];
}

const sellLabel = (refund: number): string => `Sell: +${String(refund)} glint`;

function resizeRows(lines: HTMLElement, rows: HTMLParagraphElement[], size: number): void {
  while (rows.length < size) {
    const row = element("p", "ui-selection-line");
    rows.push(row);
    lines.append(row);
  }
  while (rows.length > size) rows.pop()?.remove();
}

function mountUnitList(
  panel: HTMLElement,
  onQueue: QueueHandler,
): { wrapper: HTMLElement; menu: ReturnType<typeof mountProductionMenu> } {
  const wrapper = element("div", "ui-structure-units");
  wrapper.hidden = true;
  const menu = mountProductionMenu(wrapper, onQueue, "Train units", "ui-trainable");
  panel.append(wrapper);
  return { wrapper, menu };
}

export function mountStructurePanel(
  root: HTMLElement,
  actions: StructurePanelActions,
): StructurePanel {
  const panel = element("section", "ui-selection ui-structure");
  panel.setAttribute("aria-label", "Selected structure");
  panel.hidden = true;
  const lines = element("div", "ui-structure-lines");
  const lifetime = new AbortController();
  const units = mountUnitList(panel, actions.onQueue);
  const queue = element("ul", "ui-structure-queue");
  const queueRows = new Map<number, QueueRow>();
  const queueSpec = queueRowSpec(actions.onCancel);
  const sell = button("", actions.onSell, lifetime.signal);
  const clearRally = button("Clear rally", actions.onClearRally, lifetime.signal);
  clearRally.classList.add("ui-structure-rally-clear");
  clearRally.hidden = true;
  sell.classList.add("ui-structure-sell");
  panel.prepend(lines, clearRally);
  panel.append(queue, sell);
  const rows: HTMLParagraphElement[] = [];
  root.append(panel);
  return {
    update(view) {
      setHidden(panel, view === undefined);
      if (!view) return;
      const text = structureLines(view);
      resizeRows(lines, rows, text.length);
      text.forEach((line, index) => {
        setText(rows[index], line);
      });
      setHidden(clearRally, view.canRally !== true || view.rally === undefined);
      setHidden(units.wrapper, view.units.length === 0);
      units.menu.update(view.units);
      syncKeyedRows(queue, queueRows, view.queue, queueSpec);
      setHidden(queue, view.queue.length === 0);
      sell.disabled = view.sellBlocked !== undefined;
      setText(sell, view.sellBlocked ?? sellLabel(view.refund));
    },
    focusUnits() {
      units.menu.focusNext();
    },
    dispose() {
      lifetime.abort();
      units.menu.dispose();
      panel.remove();
    },
  };
}
