export interface AlertableUnit {
  readonly id: number;
  readonly alerted: boolean;
}

export function alertedUnitIds(units: readonly AlertableUnit[]): number[] {
  return units.filter((unit) => unit.alerted).map((unit) => unit.id);
}
