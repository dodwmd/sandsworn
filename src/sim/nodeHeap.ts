const INITIAL_CAPACITY = 64;

export class NodeHeap {
  private indices = new Int32Array(INITIAL_CAPACITY);
  private scores = new Int32Array(INITIAL_CAPACITY);
  private length = 0;

  isEmpty(): boolean {
    return this.length === 0;
  }

  push(index: number, score: number): void {
    if (this.length === this.indices.length) this.grow();
    this.indices[this.length] = index;
    this.scores[this.length] = score;
    this.siftUp(this.length);
    this.length++;
  }

  pop(): number {
    if (this.length === 0) throw new RangeError("pop from an empty NodeHeap");
    const top = this.indices[0];
    this.length--;
    this.indices[0] = this.indices[this.length];
    this.scores[0] = this.scores[this.length];
    this.siftDown(0);
    return top;
  }

  private grow(): void {
    const capacity = this.indices.length * 2;
    const indices = new Int32Array(capacity);
    const scores = new Int32Array(capacity);
    indices.set(this.indices);
    scores.set(this.scores);
    this.indices = indices;
    this.scores = scores;
  }

  private isBefore(a: number, b: number): boolean {
    if (this.scores[a] !== this.scores[b]) return this.scores[a] < this.scores[b];
    return this.indices[a] < this.indices[b];
  }

  private swap(a: number, b: number): void {
    const index = this.indices[a];
    const score = this.scores[a];
    this.indices[a] = this.indices[b];
    this.scores[a] = this.scores[b];
    this.indices[b] = index;
    this.scores[b] = score;
  }

  private siftUp(start: number): void {
    let child = start;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (!this.isBefore(child, parent)) return;
      this.swap(child, parent);
      child = parent;
    }
  }

  private siftDown(start: number): void {
    let parent = start;
    for (;;) {
      const best = this.bestOfFamily(parent);
      if (best === parent) return;
      this.swap(parent, best);
      parent = best;
    }
  }

  private bestOfFamily(parent: number): number {
    const left = 2 * parent + 1;
    const right = left + 1;
    let best = parent;
    if (left < this.length && this.isBefore(left, best)) best = left;
    if (right < this.length && this.isBefore(right, best)) best = right;
    return best;
  }
}
