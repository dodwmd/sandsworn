export interface UnitChanges {
  readonly present: readonly number[];
  readonly structures: readonly number[];
  readonly died: readonly number[];
}

export function stillThere(
  ids: readonly number[],
  { present, structures, died }: UnitChanges,
): number[] {
  const alive = new Set([...present, ...structures]);
  for (const id of died) alive.delete(id);
  return ids.filter((id) => alive.has(id));
}
