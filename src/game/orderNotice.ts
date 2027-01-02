import { element, type Dispose } from "../ui/dom";

const SHOWN_SECONDS = 3;

export interface OrderNotice {
  show(text: string): void;
  step(deltaSeconds: number): void;
  dispose: Dispose;
}

export function createOrderNotice(host: HTMLElement): OrderNotice {
  const label = element("div", "ui-order-notice");
  label.setAttribute("role", "status");
  label.hidden = true;
  host.append(label);
  let remaining = 0;
  return {
    show(text) {
      label.textContent = text;
      label.hidden = false;
      remaining = SHOWN_SECONDS;
    },
    step(deltaSeconds) {
      if (label.hidden) return;
      remaining -= deltaSeconds;
      if (remaining <= 0) label.hidden = true;
    },
    dispose() {
      label.remove();
    },
  };
}
