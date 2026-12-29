import { element, setHidden, setText, type Dispose } from "./dom";

export interface UnitPanelView {
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly cargo: { readonly amount: number; readonly capacity: number } | undefined;
  readonly order: string;
}

export interface SelectionPanelView {
  readonly count: number;
  readonly unit: UnitPanelView | undefined;
}

export interface SelectionPanel {
  update(view: SelectionPanelView): void;
  dispose: Dispose;
}

function unitLines(unit: UnitPanelView): string[] {
  const cargo = unit.cargo && `Cargo ${String(unit.cargo.amount)} / ${String(unit.cargo.capacity)}`;
  return [
    unit.name,
    `Health ${String(unit.hp)} / ${String(unit.maxHp)}`,
    ...(cargo ? [cargo] : []),
    `Order: ${unit.order}`,
  ];
}

export function panelLines(view: SelectionPanelView): string[] {
  if (view.count === 0) return [];
  if (view.unit) return unitLines(view.unit);
  return [`${String(view.count)} units selected`];
}

function resizeRows(panel: HTMLElement, rows: HTMLParagraphElement[], size: number): void {
  while (rows.length < size) {
    const row = element("p", "ui-selection-line");
    rows.push(row);
    panel.append(row);
  }
  while (rows.length > size) rows.pop()?.remove();
}

export function mountSelectionPanel(root: HTMLElement): SelectionPanel {
  const panel = element("section", "ui-selection");
  panel.setAttribute("aria-label", "Selection");
  panel.hidden = true;
  const rows: HTMLParagraphElement[] = [];
  root.append(panel);
  return {
    update(view) {
      const lines = panelLines(view);
      setHidden(panel, lines.length === 0);
      resizeRows(panel, rows, lines.length);
      lines.forEach((line, index) => {
        setText(rows[index], line);
      });
    },
    dispose() {
      panel.remove();
    },
  };
}
