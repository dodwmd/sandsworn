import { element, type Dispose } from "./dom";

interface SidebarItem {
  id: string;
  name: string;
  cost: number;
  enabled: boolean;
  progress?: number;
}

export interface SidebarModel {
  supplies: number;
  powerProduced: number;
  powerUsed: number;
  items: SidebarItem[];
}

type BuildHandler = (id: string) => void;

export interface Sidebar {
  update(model: SidebarModel): void;
  onBuild(callback: BuildHandler): void;
  dispose: Dispose;
}

interface ItemRow {
  button: HTMLButtonElement;
  label: HTMLSpanElement;
  bar: HTMLProgressElement;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function createRow(id: string, fire: BuildHandler): ItemRow {
  const button = element("button", "ui-sidebar-item");
  const label = element("span", "ui-sidebar-label");
  const bar = element("progress", "ui-sidebar-progress");
  bar.max = 1;
  button.append(label, bar);
  button.addEventListener("click", () => {
    fire(id);
  });
  return { button, label, bar };
}

function updateRow(row: ItemRow, item: SidebarItem): void {
  row.button.disabled = !item.enabled;
  row.label.textContent = `${item.name} (${String(item.cost)})`;
  row.bar.hidden = item.progress === undefined;
  row.bar.value = clamp01(item.progress ?? 0);
}

function powerText(model: SidebarModel): string {
  const text = `Power ${String(model.powerUsed)} / ${String(model.powerProduced)}`;
  return model.powerUsed > model.powerProduced ? `${text} (low)` : text;
}

export function createSidebar(root: HTMLElement): Sidebar {
  const panel = element("aside", "ui-sidebar");
  const supplies = element("p", "ui-supplies");
  const power = element("p", "ui-power");
  const rows = new Map<string, ItemRow>();
  let handler: BuildHandler | undefined;
  const fire: BuildHandler = (id) => {
    handler?.(id);
  };
  panel.append(supplies, power);
  root.append(panel);

  function syncRows(items: SidebarItem[]): void {
    const ids = new Set(items.map((item) => item.id));
    for (const [id, row] of rows) {
      if (ids.has(id)) continue;
      row.button.remove();
      rows.delete(id);
    }
    items.forEach((item, index) => {
      const row = rows.get(item.id) ?? createRow(item.id, fire);
      rows.set(item.id, row);
      updateRow(row, item);
      if (panel.children[index + 2] !== row.button)
        panel.insertBefore(row.button, panel.children[index + 2] ?? null);
    });
  }

  return {
    update(model) {
      supplies.textContent = `Supplies ${String(model.supplies)}`;
      power.textContent = powerText(model);
      power.className =
        model.powerUsed > model.powerProduced ? "ui-power ui-low-power" : "ui-power";
      syncRows(model.items);
    },
    onBuild(callback) {
      handler = callback;
    },
    dispose() {
      panel.remove();
    },
  };
}
