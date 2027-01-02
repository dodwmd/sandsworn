export class AlertThrottle {
  private readonly lastTaken: Int32Array;

  constructor(
    capacity: number,
    private readonly cooldownTicks: number,
  ) {
    this.lastTaken = new Int32Array(capacity).fill(-cooldownTicks);
  }

  take(id: number, tick: number): boolean {
    if (tick - this.lastTaken[id] < this.cooldownTicks) return false;
    this.lastTaken[id] = tick;
    return true;
  }
}
