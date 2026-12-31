export const MOST_PROBES = 3;
const STALL_RETRY_WINDOW = 40;

export function retriesOnlyRightAfterALaunch(ticks: readonly number[]): boolean {
  return ticks.every((tick, i) => i === 0 || tick - ticks[i - 1] <= STALL_RETRY_WINDOW);
}
