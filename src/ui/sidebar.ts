import { element, type Dispose } from "./dom";
import { syncKeyedRows, type RowSpec } from "./keyedRows";
import { showPower } from "./powerReadout";

export interface SidebarItem {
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

function rowSpec(fire: BuildHandler): RowSpec<string, SidebarItem, ItemRow> {
  return {
    keyOf: (item) => item.id,
    create: (item) => createRow(item.id, fire),
    update: updateRow,
    nodeOf: (row) => row.button,
  };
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
  const list = element("div", "ui-sidebar-items");
  panel.append(supplies, power, list);
  root.append(panel);

  const spec = rowSpec(fire);

  return {
    update(model) {
      supplies.textContent = `Supplies ${String(model.supplies)}`;
      showPower(power, model);
      syncKeyedRows(list, rows, model.items, spec);
    },
    onBuild(callback) {
      handler = callback;
    },
    dispose() {
      panel.remove();
    },
  };
}
