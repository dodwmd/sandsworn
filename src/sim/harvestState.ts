export const HarvestState = {
  Idle: 0,
  ToGlint: 1,
  Mining: 2,
  ToRefinery: 3,
  Unloading: 4,
  Waiting: 5,
  WaitingForCell: 6,
} as const;

export function isWaiting(state: number): boolean {
  return state === HarvestState.Waiting || state === HarvestState.WaitingForCell;
}
