export type Pending<T> = Map<number, (outcome: T | Error) => void>;

export interface Settlement<T> {
  onReply(outcome: T | Error): void;
  onTimeout(): void;
}

export function track<T>(
  pending: Pending<T>,
  id: number,
  timeoutMs: number,
  settlement: Settlement<T>,
): void {
  const timer = setTimeout(() => {
    pending.delete(id);
    settlement.onTimeout();
  }, timeoutMs);
  pending.set(id, (outcome) => {
    clearTimeout(timer);
    pending.delete(id);
    settlement.onReply(outcome);
  });
}
