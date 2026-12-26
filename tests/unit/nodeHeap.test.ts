import { describe, expect, it } from "vitest";
import { NodeHeap } from "../../src/sim/nodeHeap";
import { Rng } from "../../src/sim/rng";

interface Entry {
  index: number;
  score: number;
}

const drain = (heap: NodeHeap): number[] => {
  const order: number[] = [];
  while (!heap.isEmpty()) order.push(heap.pop());
  return order;
};

const expectedOrder = (entries: Entry[]): number[] =>
  [...entries].sort((a, b) => a.score - b.score || a.index - b.index).map((e) => e.index);

const filled = (entries: Entry[]): NodeHeap => {
  const heap = new NodeHeap();
  for (const e of entries) heap.push(e.index, e.score);
  return heap;
};

describe("NodeHeap", () => {
  it("starts empty", () => {
    expect(new NodeHeap().isEmpty()).toBe(true);
  });

  it("pops the lowest score first", () => {
    const heap = filled([
      { index: 1, score: 30 },
      { index: 2, score: 10 },
      { index: 3, score: 20 },
    ]);
    expect(drain(heap)).toEqual([2, 3, 1]);
  });

  it("breaks score ties by lowest index", () => {
    const heap = filled([
      { index: 9, score: 5 },
      { index: 4, score: 5 },
      { index: 7, score: 5 },
      { index: 1, score: 6 },
    ]);
    expect(drain(heap)).toEqual([4, 7, 9, 1]);
  });

  it("reports empty after draining", () => {
    const heap = filled([{ index: 1, score: 1 }]);
    heap.pop();
    expect(heap.isEmpty()).toBe(true);
  });

  it("throws a RangeError when popping an empty heap", () => {
    expect(() => new NodeHeap().pop()).toThrow(RangeError);
    const heap = filled([{ index: 1, score: 1 }]);
    heap.pop();
    expect(() => heap.pop()).toThrow(RangeError);
    expect(heap.isEmpty()).toBe(true);
  });

  it("keeps duplicate entries for the same index", () => {
    const heap = filled([
      { index: 5, score: 8 },
      { index: 5, score: 3 },
    ]);
    expect(drain(heap)).toEqual([5, 5]);
  });

  it("matches a full sort for ascending, descending and tied input", () => {
    const rng = new Rng(7);
    const sets: Entry[][] = [
      Array.from({ length: 40 }, (_, i) => ({ index: i, score: i })),
      Array.from({ length: 40 }, (_, i) => ({ index: i, score: 100 - i })),
      Array.from({ length: 300 }, (_, i) => ({ index: i, score: rng.int(0, 19) })),
    ];
    for (const entries of sets) {
      expect(drain(filled(entries))).toEqual(expectedOrder(entries));
    }
  });

  it("stays ordered when pushes and pops interleave", () => {
    const rng = new Rng(11);
    const heap = new NodeHeap();
    const model: Entry[] = [];
    for (let i = 0; i < 500; i++) {
      if (model.length > 0 && rng.int(0, 2) === 0) {
        const [first] = expectedOrder(model);
        expect(heap.pop()).toBe(first);
        model.splice(
          model.findIndex((e) => e.index === first),
          1,
        );
      } else {
        const entry = { index: 1000 + i, score: rng.int(0, 49) };
        model.push(entry);
        heap.push(entry.index, entry.score);
      }
    }
    expect(drain(heap)).toEqual(expectedOrder(model));
  });

  it("grows beyond its initial capacity", () => {
    const heap = new NodeHeap();
    for (let i = 0; i < 5000; i++) heap.push(i, 5000 - i);
    expect(heap.pop()).toBe(4999);
    expect(drain(heap)).toHaveLength(4999);
  });
});
