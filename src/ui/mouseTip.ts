import "./mouseTip.css";
import { element, setHidden, setText, type Dispose } from "./dom";
import { placeTip, type TipArea, type TipPoint } from "./tipPlacement";

export interface MouseTip {
  readonly visible: boolean;
  show(lines: readonly string[]): void;
  moveTo(pointer: TipPoint, area: TipArea): void;
  hide(): void;
  dispose: Dispose;
}

function resizeRows(node: HTMLElement, rows: HTMLElement[], size: number): void {
  while (rows.length < size) {
    const row = element("p", "ui-mouse-tip-line");
    rows.push(row);
    node.append(row);
  }
  while (rows.length > size) rows.pop()?.remove();
}

export function mountMouseTip(host: HTMLElement): MouseTip {
  const node = element("div", "ui-mouse-tip");
  node.setAttribute("role", "tooltip");
  node.hidden = true;
  const rows: HTMLElement[] = [];
  host.append(node);
  return {
    get visible() {
      return !node.hidden;
    },
    show(lines) {
      resizeRows(node, rows, lines.length);
      lines.forEach((line, index) => {
        setText(rows[index], line);
      });
      setHidden(node, false);
    },
    moveTo(pointer, area) {
      const at = placeTip(pointer, { width: node.offsetWidth, height: node.offsetHeight }, area);
      node.style.left = `${String(at.x)}px`;
      node.style.top = `${String(at.y)}px`;
    },
    hide() {
      setHidden(node, true);
    },
    dispose() {
      node.remove();
    },
  };
}
