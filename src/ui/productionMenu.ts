import { element, setHidden, setText, type Dispose } from "./dom";
import { syncKeyedRows, type RowSpec } from "./keyedRows";

export interface ProductionItemView {
  readonly id: string;
  readonly name: string;
  readonly cost: number;
  readonly queued: number;
  readonly progress?: number;
  readonly reason?: string;
}

export interface ProductionMenu {
  update(items: readonly ProductionItemView[]): void;
  dispose: Dispose;
}

interface ItemRow {
  readonly button: HTMLButtonElement;
  readonly label: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly reason: HTMLSpanElement;
}

const PERCENT = 100;

function statusText(item: ProductionItemView): string {
  if (item.queued === 0) return "";
  const progress = Math.floor((item.progress ?? 0) * PERCENT);
  return `x${String(item.queued)} ${String(progress)}%`;
}

function createRow(id: string, onQueue: (unitId: string) => void): ItemRow {
  const button = element("button", "ui-production-item");
  const label = element("span", "ui-production-label");
  const status = element("span", "ui-production-status");
  const reason = element("span", "ui-production-reason");
  button.append(label, status, reason);
  button.addEventListener("click", () => {
    onQueue(id);
  });
  return { button, label, status, reason };
}

function updateRow(row: ItemRow, item: ProductionItemView): void {
  const unavailable = item.reason !== undefined;
  if (row.button.disabled !== unavailable) row.button.disabled = unavailable;
  setText(row.label, `${item.name} (${String(item.cost)})`);
  setText(row.status, statusText(item));
  setText(row.reason, item.reason ?? "");
  setHidden(row.status, item.queued === 0);
  setHidden(row.reason, !unavailable);
}

export function mountProductionMenu(
  root: HTMLElement,
  onQueue: (unitId: string) => void,
): ProductionMenu {
  const panel = element("section", "ui-production");
  panel.setAttribute("aria-label", "Unit production");
  const rows = new Map<string, ItemRow>();
  const spec: RowSpec<string, ProductionItemView, ItemRow> = {
    keyOf: (item) => item.id,
    create: (item) => createRow(item.id, onQueue),
    update: updateRow,
    nodeOf: (row) => row.button,
  };
  root.append(panel);
  return {
    update(items) {
      syncKeyedRows(panel, rows, items, spec);
    },
    dispose() {
      panel.remove();
    },
  };
}
