import { element, type Dispose } from "./dom";

const LANE_CLASS = "ui-lane";

function laneOf(root: HTMLElement): HTMLElement {
  const existing = [...root.children].find((child) => child.classList.contains(LANE_CLASS));
  if (existing instanceof HTMLElement) return existing;
  const lane = element("div", LANE_CLASS);
  root.append(lane);
  return lane;
}

export function mountInTopLeftLane(root: HTMLElement, node: HTMLElement): Dispose {
  const lane = laneOf(root);
  lane.append(node);
  return () => {
    node.remove();
    if (lane.childElementCount === 0) lane.remove();
  };
}
