import { element, setHidden, setText, type Dispose } from "./dom";
import { percentText } from "./percent";
import { attachScrollCue } from "./scrollCue";
import { syncKeyedRows, type RowSpec } from "./keyedRows";

export interface ProductionItemView {
  readonly id: string;
  readonly name: string;
  readonly cost: number;
  readonly queued: number;
  readonly progress?: number;
  readonly ready?: boolean;
  readonly power?: number;
  readonly reason?: string;
}

export type QueueHandler = (itemId: string, clickDetail: number, shiftKey: boolean) => void;

export interface ProductionMenu {
  update(items: readonly ProductionItemView[]): void;
  focusNext(): void;
  dispose: Dispose;
}

interface ItemRow {
  readonly button: HTMLButtonElement;
  readonly label: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly reason: HTMLSpanElement;
}

function statusText(item: ProductionItemView): string {
  if (item.ready === true) return "Ready: click to place";
  if (item.queued === 0) return "";
  return `x${String(item.queued)} ${percentText(item.progress ?? 0)}`;
}

function accessibleName(item: ProductionItemView): string {
  const parts = [item.name, `${String(item.cost)} glint`];
  if (item.queued > 0) parts.push(`${String(item.queued)} queued`, percentText(item.progress ?? 0));
  if (item.ready === true) parts.push("ready to place");
  if (item.reason !== undefined) parts.push(item.reason);
  return parts.join(", ");
}

function powerText(power: number | undefined): string {
  if (power === undefined) return "";
  return `Power ${power > 0 ? "+" : ""}${String(power)}`;
}

function createRow(id: string, onQueue: QueueHandler): ItemRow {
  const button = element("button", "ui-production-item");
  const label = element("span", "ui-production-label");
  const status = element("span", "ui-production-status");
  const reason = element("span", "ui-production-reason");
  button.append(label, status, reason);
  button.addEventListener("click", (event) => {
    onQueue(id, event.detail, event.shiftKey);
  });
  return { button, label, status, reason };
}

function updateRow(row: ItemRow, item: ProductionItemView): void {
  const unavailable = item.reason !== undefined;
  if (row.button.disabled !== unavailable) row.button.disabled = unavailable;
  const name = accessibleName(item);
  if (row.button.getAttribute("aria-label") !== name) row.button.setAttribute("aria-label", name);
  setText(row.label, `${item.name} (${String(item.cost)})`);
  setText(row.status, statusText(item));
  setText(row.reason, item.reason ?? "");
  const ready = item.ready === true;
  if (row.button.classList.contains("ui-production-ready") !== ready) {
    row.button.classList.toggle("ui-production-ready", ready);
  }
  if (row.button.title !== powerText(item.power)) row.button.title = powerText(item.power);
  setHidden(row.status, statusText(item) === "");
  setHidden(row.reason, !unavailable);
}

function keepArrowsFromScrolling(event: KeyboardEvent): void {
  if (event.code === "ArrowUp" || event.code === "ArrowDown") event.preventDefault();
}

function pickable(buttons: readonly HTMLButtonElement[]): HTMLButtonElement[] {
  return buttons.filter((button) => !button.disabled);
}

function nextToFocus(panel: HTMLElement): HTMLButtonElement | undefined {
  const choices = pickable([...panel.querySelectorAll("button")]);
  const focused = choices.indexOf(document.activeElement as HTMLButtonElement);
  if (focused >= 0) return choices[(focused + 1) % choices.length];
  return choices.find((button) => button.classList.contains("ui-production-ready")) ?? choices[0];
}

export function mountProductionMenu(
  root: HTMLElement,
  onQueue: QueueHandler,
  label = "Unit production",
  variant?: string,
): ProductionMenu {
  const panel = element("section", "ui-production");
  if (variant !== undefined) panel.classList.add(variant);
  panel.setAttribute("aria-label", label);
  panel.hidden = true;
  const rows = new Map<string, ItemRow>();
  const spec: RowSpec<string, ProductionItemView, ItemRow> = {
    keyOf: (item) => item.id,
    create: (item) => createRow(item.id, onQueue),
    update: updateRow,
    nodeOf: (row) => row.button,
  };
  panel.addEventListener("keydown", keepArrowsFromScrolling);
  root.append(panel);
  const cue = attachScrollCue(panel);
  return {
    update(items) {
      setHidden(panel, false);
      syncKeyedRows(panel, rows, items, spec);
      cue.refresh();
    },
    focusNext() {
      nextToFocus(panel)?.focus();
    },
    dispose() {
      cue.dispose();
      panel.remove();
    },
  };
}
