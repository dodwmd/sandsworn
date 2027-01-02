import "./objectiveLine.css";
import { mountInTopLeftLane } from "./topLeftLane";
import { element, setHidden, setText, type Dispose } from "./dom";

export interface ObjectiveView {
  readonly objective: string;
  readonly warning: string;
}

export interface ObjectiveLine {
  update(view: ObjectiveView): void;
  dispose: Dispose;
}

export function mountObjectiveLine(root: HTMLElement): ObjectiveLine {
  const box = element("section", "ui-objective-box");
  box.setAttribute("aria-label", "Objective");
  const objective = element("p", "ui-objective");
  const warning = element("p", "ui-objective-warning");
  warning.setAttribute("role", "status");
  warning.hidden = true;
  box.append(objective, warning);
  const leave = mountInTopLeftLane(root, box);
  return {
    update(view) {
      setText(objective, view.objective);
      setText(warning, view.warning);
      setHidden(warning, view.warning === "");
    },
    dispose() {
      leave();
    },
  };
}
