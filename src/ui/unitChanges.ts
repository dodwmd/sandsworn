export interface UnitChanges {
  readonly present: readonly number[];
  readonly died: readonly number[];
}

export function stillThere(ids: readonly number[], { present, died }: UnitChanges): number[] {
  const alive = new Set(present);
  for (const id of died) alive.delete(id);
  return ids.filter((id) => alive.has(id));
}
