function sortedUnique(ids: readonly number[]): number[] {
  return [...new Set(ids)].sort((a, b) => a - b);
}

export type SelectionMode = "replace" | "add";

export function applySelection(
  current: readonly number[],
  picked: readonly number[],
  mode: SelectionMode,
): number[] {
  return sortedUnique(mode === "add" ? [...current, ...picked] : picked);
}

export function toggleSelection(current: readonly number[], id: number): number[] {
  const toggled = current.includes(id)
    ? current.filter((existing) => existing !== id)
    : [...current, id];
  return sortedUnique(toggled);
}

export interface PickModifiers {
  readonly shift: boolean;
  readonly ctrl: boolean;
}

export function applyPick(
  current: readonly number[],
  picked: readonly number[],
  modifiers: PickModifiers,
): number[] {
  if (modifiers.ctrl) return picked.reduce(toggleSelection, sortedUnique(current));
  return applySelection(current, picked, modifiers.shift ? "add" : "replace");
}
