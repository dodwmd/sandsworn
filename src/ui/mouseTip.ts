import "./mouseTip.css";
import { element, resizeLines, setHidden, setText, type Dispose } from "./dom";
import { placeTip, type TipArea, type TipPoint } from "./tipPlacement";

export interface MouseTip {
  readonly visible: boolean;
  show(lines: readonly string[]): void;
  moveTo(pointer: TipPoint, area: TipArea, covered: readonly TipArea[]): void;
  hide(): void;
  dispose: Dispose;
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
      resizeLines(node, rows, lines.length, "ui-mouse-tip-line");
      lines.forEach((line, index) => {
        setText(rows[index], line);
      });
      setHidden(node, false);
    },
    moveTo(pointer, area, covered) {
      const box = node.getBoundingClientRect();
      const size = { width: Math.ceil(box.width), height: Math.ceil(box.height) };
      const at = placeTip(pointer, size, area, covered);
      if (!at) {
        setHidden(node, true);
        return;
      }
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
