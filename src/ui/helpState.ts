export function helpIsOpen(root: HTMLElement): boolean {
  return root.querySelector<HTMLElement>('[role="dialog"]')?.hidden === false;
}
