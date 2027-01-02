import { button, element, resizeLines, setHidden, setText, type Dispose } from "./dom";
import { syncKeyedRows } from "./keyedRows";
import { mountProductionMenu, type ProductionItemView, type QueueHandler } from "./productionMenu";
import { queueRowSpec, type QueueRow, type QueueRowView } from "./queueRows";
import { attachScrollCue } from "./scrollCue";
import { createSlotReserve } from "./slotReserve";

export type RepairState = "off" | "on" | "paused" | "full";

export interface StructurePanelView {
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly units: readonly ProductionItemView[];
  readonly queue: readonly QueueRowView[];
  readonly queueLimit: number;
  readonly refund: number;
  readonly sellBlocked?: string;
  readonly repair: RepairState;
  readonly canRally?: boolean;
  readonly rally?: { readonly x: number; readonly y: number };
}

export interface StructurePanelActions {
  readonly onSell: () => void;
  readonly onRepair: () => void;
  readonly onClearRally: () => void;
  readonly onQueue: (unitId: string, shiftKey: boolean) => void;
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

function showLines(lines: HTMLElement, rows: HTMLElement[], text: readonly string[]): void {
  resizeLines(lines, rows, text.length, "ui-selection-line");
  text.forEach((line, index) => {
    setText(rows[index], line);
  });
}

const REPAIR_LABELS: Readonly<Record<RepairState, string>> = {
  off: "Repair: off",
  on: "Repair: on",
  paused: "Repair: paused",
  full: "Repair: full health",
};

const REPAIR_HINTS: Readonly<Record<RepairState, string>> = {
  off: "Repair this structure for glint",
  on: "Repairing; click to stop",
  paused: "Not enough glint to pay for the repair",
  full: "Already at full health",
};

const sellLabel = (refund: number): string => `Sell: +${String(refund)} glint`;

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

interface PanelControls {
  readonly sell: HTMLButtonElement;
  readonly repair: HTMLButtonElement;
  readonly clearRally: HTMLButtonElement;
}

function classedButton(
  text: string,
  onClick: () => void,
  signal: AbortSignal,
  name: string,
): HTMLButtonElement {
  const control = button(text, onClick, signal);
  control.classList.add(name);
  return control;
}

function mountControls(actions: StructurePanelActions, signal: AbortSignal): PanelControls {
  return {
    sell: classedButton("", actions.onSell, signal, "ui-structure-sell"),
    repair: classedButton("", actions.onRepair, signal, "ui-structure-repair"),
    clearRally: classedButton(
      "Clear rally",
      actions.onClearRally,
      signal,
      "ui-structure-rally-clear",
    ),
  };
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
  const scroll = element("div", "ui-structure-scroll");
  const units = mountUnitList(scroll, (unitId, _clickDetail, shiftKey) => {
    actions.onQueue(unitId, shiftKey);
  });
  const queue = element("ul", "ui-structure-queue");
  const queueRows = new Map<number, QueueRow>();
  const queueSpec = queueRowSpec(actions.onCancel);
  const { sell, repair, clearRally } = mountControls(actions, lifetime.signal);
  panel.prepend(lines, clearRally, repair, sell);
  scroll.append(queue);
  panel.append(scroll);
  const rows: HTMLElement[] = [];
  root.append(panel);
  const cue = attachScrollCue(scroll);
  const reserve = createSlotReserve(root, panel);
  return {
    update(view) {
      setHidden(panel, view === undefined);
      if (!view) {
        reserve.close();
        return;
      }
      reserve.show(view.units.length, view.units.length > 0 ? view.queueLimit : 0);
      showLines(lines, rows, structureLines(view));
      setHidden(clearRally, view.canRally !== true);
      clearRally.disabled = view.rally === undefined;
      setHidden(units.wrapper, view.units.length === 0);
      units.menu.update(view.units);
      syncKeyedRows(queue, queueRows, view.queue, queueSpec);
      setHidden(queue, view.queue.length === 0);
      repair.disabled = view.repair === "full";
      repair.setAttribute("aria-pressed", String(view.repair === "on" || view.repair === "paused"));
      setText(repair, REPAIR_LABELS[view.repair]);
      repair.title = REPAIR_HINTS[view.repair];
      sell.disabled = view.sellBlocked !== undefined;
      setText(sell, view.sellBlocked ?? sellLabel(view.refund));
      cue.refresh();
    },
    focusUnits() {
      units.menu.focusNext();
    },
    dispose() {
      lifetime.abort();
      cue.dispose();
      reserve.dispose();
      units.menu.dispose();
      panel.remove();
    },
  };
}
