import "./ui.css";

export type Dispose = () => void;

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(
  label: string,
  onClick: () => void,
  signal?: AbortSignal,
): HTMLButtonElement {
  const node = element("button", "ui-button", label);
  node.addEventListener("click", onClick, { signal });
  return node;
}

export function mount(root: HTMLElement, screen: HTMLElement): Dispose {
  root.replaceChildren(screen);
  return () => {
    screen.remove();
  };
}

export function resizeLines(
  parent: HTMLElement,
  rows: HTMLElement[],
  size: number,
  className: string,
): void {
  while (rows.length < size) {
    const row = element("p", className);
    rows.push(row);
    parent.append(row);
  }
  while (rows.length > size) rows.pop()?.remove();
}

export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function setHidden(node: HTMLElement, hidden: boolean): void {
  if (node.hidden !== hidden) node.hidden = hidden;
}
