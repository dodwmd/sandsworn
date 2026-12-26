import { button, element, mount, type Dispose } from "./dom";

export type Outcome = "victory" | "defeat";

const TITLES: Record<Outcome, string> = { victory: "Victory", defeat: "Defeat" };

export function showResult(root: HTMLElement, outcome: Outcome, onRestart: () => void): Dispose {
  const screen = element("section", `ui-screen ui-result ui-${outcome}`);
  screen.append(element("h1", "ui-title", TITLES[outcome]), button("Restart", onRestart));
  return mount(root, screen);
}
