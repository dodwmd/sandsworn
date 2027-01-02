import { mountInTopLeftLane } from "./topLeftLane";
import { element, setHidden, setText, type Dispose } from "./dom";

export interface AlertBanner {
  show(message: string): void;
  dispose: Dispose;
}

export function mountAlertBanner(root: HTMLElement, onJump: () => void): AlertBanner {
  const node = element("button", "ui-alert-banner");
  node.type = "button";
  node.hidden = true;
  node.addEventListener("click", onJump);
  const leave = mountInTopLeftLane(root, node);
  return {
    show(message) {
      setText(node, message);
      setHidden(node, message === "");
    },
    dispose() {
      node.removeEventListener("click", onJump);
      leave();
    },
  };
}
