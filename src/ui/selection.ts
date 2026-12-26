function sortedUnique(ids: readonly number[]): number[] {
  return [...new Set(ids)].sort((a, b) => a - b);
}

export function applySelection(
  current: readonly number[],
  picked: readonly number[],
  additive: boolean,
): number[] {
  return sortedUnique(additive ? [...current, ...picked] : picked);
}

export function toggleSelection(current: readonly number[], id: number): number[] {
  return current.includes(id)
    ? current.filter((existing) => existing !== id)
    : sortedUnique([...current, id]);
}
