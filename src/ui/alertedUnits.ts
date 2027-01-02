export interface AlertableUnit {
  readonly id: number;
  readonly owner: number;
  readonly alerted: boolean;
}

export function alertedUnitIds(units: readonly AlertableUnit[], viewerOwner: number): number[] {
  return units.filter((unit) => unit.alerted && unit.owner === viewerOwner).map((unit) => unit.id);
}
