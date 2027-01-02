import { element, resizeLines, setHidden, setText, type Dispose } from "./dom";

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
  readonly stormed?: boolean;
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

const STORM_WARNING = "In the storm: move to rock or beside a structure";

function selectionLines(view: SelectionPanelView): string[] {
  if (view.unit) return unitLines(view.unit);
  return [`${String(view.count)} units selected`];
}

export function panelLines(view: SelectionPanelView): string[] {
  if (view.count === 0) return [];
  return view.stormed === true ? [...selectionLines(view), STORM_WARNING] : selectionLines(view);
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
      resizeLines(panel, rows, lines.length, "ui-selection-line");
      lines.forEach((line, index) => {
        setText(rows[index], line);
      });
    },
    dispose() {
      panel.remove();
    },
  };
}
