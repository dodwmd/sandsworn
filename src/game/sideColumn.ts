import { element } from "../ui/dom";

export interface SideColumn {
  readonly column: HTMLElement;
  readonly top: HTMLElement;
  readonly slot: HTMLElement;
}

export function mountSideColumn(root: HTMLElement): SideColumn {
  const column = element("div", "ui-side");
  const top = element("div", "ui-side-top");
  const slot = element("div", "ui-side-slot");
  column.append(top, slot);
  root.append(column);
  return { column, top, slot };
}
