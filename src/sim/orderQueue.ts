export interface OrderLeg {
  readonly order: number;
  readonly x: number;
  readonly y: number;
  readonly targetId: number;
  readonly targetGen: number;
}

export class OrderQueues {
  private readonly legs = new Map<number, OrderLeg[]>();

  lengthOf(id: number): number {
    return this.legs.get(id)?.length ?? 0;
  }

  append(id: number, leg: OrderLeg): void {
    const queue = this.legs.get(id);
    if (queue) queue.push(leg);
    else this.legs.set(id, [leg]);
  }

  takeAll(id: number): OrderLeg[] {
    const queue = this.legs.get(id) ?? [];
    this.legs.delete(id);
    return queue;
  }

  restore(id: number, legs: readonly OrderLeg[]): void {
    if (legs.length > 0) this.legs.set(id, [...legs]);
  }

  clear(id: number): void {
    this.legs.delete(id);
  }

  idsAscending(): number[] {
    return [...this.legs.keys()].sort((a, b) => a - b);
  }

  legsOf(id: number): readonly OrderLeg[] {
    return this.legs.get(id) ?? [];
  }
}
