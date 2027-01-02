export interface Milestone {
  readonly structures: Record<string, number>;
  readonly minimumUnits: Record<string, number>;
}

function every(step: number, from: number, to: number): number[] {
  return Array.from({ length: (to - from) / step + 1 }, (_, index) => from + index * step);
}

export const WIN_PHASES: readonly number[] = every(500, 500, 12000);

export const REPEAT_UNTIL = 2500;

export const MILESTONES: Partial<Record<number, Milestone>> = {
  1000: {
    structures: { yard: 1, power: 1, refinery: 1, barracks: 1, factory: 1 },
    minimumUnits: { harvester: 2, infantry: 4 },
  },
  2500: {
    structures: { yard: 1, power: 2, refinery: 1, barracks: 2, factory: 2, emplacement: 1 },
    minimumUnits: { harvester: 1, infantry: 4 },
  },
  9000: {
    structures: { yard: 1, power: 2, refinery: 1, barracks: 2, factory: 2, emplacement: 1 },
    minimumUnits: { "medium-tank": 10, artillery: 2, infantry: 8 },
  },
};
