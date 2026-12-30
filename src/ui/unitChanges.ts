export interface UnitChanges {
  readonly present: readonly number[];
  readonly structures: readonly number[];
  readonly died: readonly number[];
}

export function stillThere(
  ids: readonly number[],
  alive: readonly number[],
  died: readonly number[],
): number[] {
  const living = new Set(alive);
  for (const id of died) living.delete(id);
  return ids.filter((id) => living.has(id));
}
