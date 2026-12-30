import { button, element, setHidden, setText, type Dispose } from "./dom";

export interface StructurePanelView {
  readonly name: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly queue: readonly string[];
  readonly refund: number;
  readonly sellBlocked?: string;
  readonly canRally?: boolean;
  readonly rally?: { readonly x: number; readonly y: number };
}

export interface StructurePanel {
  update(view: StructurePanelView | undefined): void;
  dispose: Dispose;
}

function rallyLines(view: StructurePanelView): string[] {
  if (view.canRally !== true) return [];
  return [view.rally ? `Rally: ${String(view.rally.x)},${String(view.rally.y)}` : "No rally"];
}

export function structureLines(view: StructurePanelView): string[] {
  return [
    view.name,
    `Health ${String(view.hp)} / ${String(view.maxHp)}`,
    ...rallyLines(view),
    ...view.queue.map((entry) => `Building: ${entry}`),
  ];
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

export function mountStructurePanel(
  root: HTMLElement,
  onSell: () => void,
  onClearRally: () => void,
): StructurePanel {
  const panel = element("section", "ui-selection ui-structure");
  panel.setAttribute("aria-label", "Selected structure");
  panel.hidden = true;
  const lines = element("div", "ui-structure-lines");
  const lifetime = new AbortController();
  const sell = button("", onSell, lifetime.signal);
  const clearRally = button("Clear rally", onClearRally, lifetime.signal);
  clearRally.classList.add("ui-structure-rally-clear");
  clearRally.hidden = true;
  panel.append(lines, sell, clearRally);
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
      sell.disabled = view.sellBlocked !== undefined;
      setText(sell, view.sellBlocked ?? sellLabel(view.refund));
    },
    dispose() {
      lifetime.abort();
      panel.remove();
    },
  };
}
