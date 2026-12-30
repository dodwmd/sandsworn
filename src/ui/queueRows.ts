import { element, setText } from "./dom";
import type { RowSpec } from "./keyedRows";

export interface QueueRowView {
  readonly id: number;
  readonly label: string;
  readonly cancelLabel: string;
}

export interface QueueRow {
  readonly item: HTMLLIElement;
  readonly label: HTMLSpanElement;
  readonly cancel: HTMLButtonElement;
}

function createQueueRow(entry: QueueRowView, onCancel: (id: number) => void): QueueRow {
  const item = element("li", "ui-hud-entry");
  const label = element("span", "ui-hud-entry-label");
  const cancel = element("button", "ui-hud-cancel", "x");
  cancel.addEventListener("click", () => {
    onCancel(entry.id);
  });
  item.append(label, cancel);
  return { item, label, cancel };
}

export function queueRowSpec(
  onCancel: (id: number) => void,
): RowSpec<number, QueueRowView, QueueRow> {
  return {
    keyOf: (entry) => entry.id,
    create: (entry) => createQueueRow(entry, onCancel),
    update: (row, entry) => {
      setText(row.label, entry.label);
      if (row.cancel.getAttribute("aria-label") !== entry.cancelLabel) {
        row.cancel.setAttribute("aria-label", entry.cancelLabel);
      }
    },
    nodeOf: (row) => row.item,
  };
}
