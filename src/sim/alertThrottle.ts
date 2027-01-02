export class AlertThrottle {
  private readonly lastTaken: Int32Array;
  private readonly lastGen: Uint16Array;

  constructor(
    capacity: number,
    private readonly cooldownTicks: number,
  ) {
    this.lastTaken = new Int32Array(capacity).fill(-cooldownTicks);
    this.lastGen = new Uint16Array(capacity);
  }

  take(id: number, gen: number, tick: number): boolean {
    const sameAsset = this.lastGen[id] === gen;
    if (sameAsset && tick - this.lastTaken[id] < this.cooldownTicks) return false;
    this.lastTaken[id] = tick;
    this.lastGen[id] = gen;
    return true;
  }
}
