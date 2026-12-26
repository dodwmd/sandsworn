type Blocked = (x: number, y: number) => boolean;

export class CallRecorder {
  calls = 0;
  private readonly seen = new Set<string>();

  constructor(private readonly answer: Blocked) {}

  readonly predicate: Blocked = (x, y) => {
    this.calls++;
    this.seen.add(`${x},${y}`);
    return this.answer(x, y);
  };

  get distinctCells(): number {
    return this.seen.size;
  }
}
