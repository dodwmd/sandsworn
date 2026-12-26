import { button, element, mount, type Dispose } from "./dom";
import { OUTCOME_LABELS, type Outcome } from "./outcome";

export function showResult(root: HTMLElement, outcome: Outcome, onRestart: () => void): Dispose {
  const screen = element("section", `ui-screen ui-result ui-${outcome}`);
  screen.append(element("h1", "ui-title", OUTCOME_LABELS[outcome]), button("Restart", onRestart));
  return mount(root, screen);
}
