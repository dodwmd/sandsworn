import { setText } from "./dom";

export interface PowerFigures {
  readonly powerProduced: number;
  readonly powerUsed: number;
}

export function showPower(node: HTMLElement, figures: PowerFigures): void {
  const low = figures.powerUsed > figures.powerProduced;
  const base = `Power ${String(figures.powerUsed)} / ${String(figures.powerProduced)}`;
  setText(node, low ? `${base} (low)` : base);
  if (node.classList.contains("ui-low-power") !== low) node.classList.toggle("ui-low-power", low);
}
