export type NowMs = () => number;

export const MAX_FRAME_SECONDS = 0.1;
const MS_PER_SECOND = 1000;

export const monotonicNow: NowMs = () => performance.now();

export function createFrameClock(now: NowMs): () => number {
  let previous: number | undefined;
  return () => {
    const current = now();
    const elapsed = previous === undefined ? 0 : (current - previous) / MS_PER_SECOND;
    previous = current;
    return Math.min(Math.max(elapsed, 0), MAX_FRAME_SECONDS);
  };
}
