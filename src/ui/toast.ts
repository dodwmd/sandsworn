import { mountInTopLeftLane } from "./topLeftLane";
import { element, setHidden, setText, type Dispose } from "./dom";

export interface Toast {
  show(message: string): void;
  dispose: Dispose;
}

export function mountToast(root: HTMLElement, modifier = ""): Toast {
  const node = element("p", `ui-toast ${modifier}`.trim());
  node.setAttribute("role", "status");
  node.hidden = true;
  const leave = mountInTopLeftLane(root, node);
  return {
    show(message) {
      setText(node, message);
      setHidden(node, message === "");
    },
    dispose() {
      leave();
    },
  };
}
