import { element, type Dispose } from "./dom";

interface SidebarItem {
  id: string;
  name: string;
  cost: number;
  enabled: boolean;
  progress?: number;
}

export interface SidebarModel {
  credits: number;
  powerProduced: number;
  powerUsed: number;
  items: SidebarItem[];
}

type BuildHandler = (id: string) => void;

function noop(): void {
  return;
}

export interface Sidebar {
  update(model: SidebarModel): void;
  onBuild(callback: BuildHandler): void;
  dispose: Dispose;
}

function powerReadout(model: SidebarModel): HTMLElement {
  const lowPower = model.powerUsed > model.powerProduced;
  const className = lowPower ? "ui-power ui-low-power" : "ui-power";
  return element(
    "p",
    className,
    `Power ${String(model.powerUsed)} / ${String(model.powerProduced)}`,
  );
}

function progressBar(progress: number): HTMLElement {
  const track = element("span", "ui-sidebar-track");
  const bar = element("span", "ui-sidebar-progress");
  bar.style.width = `${String(Math.round(Math.min(Math.max(progress, 0), 1) * 100))}%`;
  track.append(bar);
  return track;
}

function itemButton(item: SidebarItem, fire: (id: string) => void): HTMLButtonElement {
  const node = element("button", "ui-sidebar-item", `${item.name} (${String(item.cost)})`);
  node.disabled = !item.enabled;
  node.addEventListener("click", () => {
    if (item.enabled) fire(item.id);
  });
  if (item.progress !== undefined) node.append(progressBar(item.progress));
  return node;
}

export function createSidebar(root: HTMLElement): Sidebar {
  const panel = element("aside", "ui-sidebar");
  let handler: BuildHandler = noop;
  const fire = (id: string): void => {
    handler(id);
  };
  root.append(panel);
  return {
    update(model) {
      panel.replaceChildren(
        element("p", "ui-credits", `Credits ${String(model.credits)}`),
        powerReadout(model),
        ...model.items.map((item) => itemButton(item, fire)),
      );
    },
    onBuild(callback) {
      handler = callback;
    },
    dispose() {
      panel.remove();
    },
  };
}
