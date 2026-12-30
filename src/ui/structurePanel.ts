import { button, element, resizeLines, setHidden, setText, type Dispose } from "./dom";

export interface StructurePanelView {
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly queue: readonly string[];
  readonly refund: number;
  readonly sellBlocked?: string;
}

export interface StructurePanel {
  update(view: StructurePanelView | undefined): void;
  dispose: Dispose;
}

export function structureLines(view: StructurePanelView): string[] {
  return [
    view.name,
    `Health ${String(view.hp)} / ${String(view.maxHp)}`,
    ...view.queue.map((entry) => `Building: ${entry}`),
  ];
}

const sellLabel = (refund: number): string => `Sell: +${String(refund)} glint`;

export function mountStructurePanel(root: HTMLElement, onSell: () => void): StructurePanel {
  const panel = element("section", "ui-selection ui-structure");
  panel.setAttribute("aria-label", "Selected structure");
  panel.hidden = true;
  const lines = element("div", "ui-structure-lines");
  const lifetime = new AbortController();
  const sell = button("", onSell, lifetime.signal);
  panel.append(lines, sell);
  const rows: HTMLElement[] = [];
  root.append(panel);
  return {
    update(view) {
      setHidden(panel, view === undefined);
      if (!view) return;
      const text = structureLines(view);
      resizeLines(lines, rows, text.length, "ui-selection-line");
      text.forEach((line, index) => {
        setText(rows[index], line);
      });
      sell.disabled = view.sellBlocked !== undefined;
      setText(sell, view.sellBlocked ?? sellLabel(view.refund));
    },
    dispose() {
      lifetime.abort();
      panel.remove();
    },
  };
}
