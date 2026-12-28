const PERCENT = 100;

export function percentText(progress: number): string {
  return `${String(Math.floor(progress * PERCENT))}%`;
}
