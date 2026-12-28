export const HarvestState = {
  Idle: 0,
  ToGlint: 1,
  Mining: 2,
  ToRefinery: 3,
  Unloading: 4,
  Waiting: 5,
  WaitingForCell: 6,
  LiftedToGlint: 7,
  LiftedToRefinery: 8,
} as const;
