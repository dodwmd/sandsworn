import { describe, expect, it } from "vitest";
import { readArrayLike } from "../../src/sim/read-array";

const CAP = 8;
const FAST_MS = 200;

interface Probe {
  source: ArrayLike<unknown>;
  lengthReads: () => number;
  indexReads: () => number[];
}

function probeWith(lengths: unknown[], items: unknown[]): Probe {
  let lengthReads = 0;
  const indexReads: number[] = [];
  const source = new Proxy(items, {
    get(target, key, receiver): unknown {
      if (key === "length") return lengths[Math.min(lengthReads++, lengths.length - 1)];
      if (typeof key === "string" && /^\d+$/.test(key)) indexReads.push(Number(key));
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  return { source, lengthReads: () => lengthReads, indexReads: () => indexReads };
}

const lengthAttacks: [string, unknown[]][] = [
  ["2**32-1", [2 ** 32 - 1]],
  ["one past the cap", [CAP + 1]],
  ["fraction", [1.5]],
  ["negative", [-1]],
  ["numeric string", ["3"]],
  ["NaN", [Number.NaN]],
  ["Infinity", [Number.POSITIVE_INFINITY]],
  ["unsafe integer", [2 ** 53]],
  ["object", [{}]],
];

class Subclassed extends Array<unknown> {}

const getterThatThrows = (): unknown[] => {
  const items = [1, 2, 3];
  Object.defineProperty(items, 1, {
    get: () => {
      throw new Error("boom");
    },
  });
  return items;
};

describe("readArrayLike", () => {
  it.each(lengthAttacks)("rejects a bad length: %s, reading length once", (_name, lengths) => {
    const probe = probeWith(lengths, [1, 2, 3]);
    const started = performance.now();
    expect(() => readArrayLike(probe.source, CAP)).toThrow(RangeError);
    expect(performance.now() - started).toBeLessThan(FAST_MS);
    expect(probe.lengthReads()).toBe(1);
    expect(probe.indexReads()).toEqual([]);
  });

  it.each<[string, unknown[], unknown[], number[]]>([
    ["huge on second read", [1, 10_000_000], ["a"], [0]],
    ["2**32-1 on second read", [1, 2 ** 32 - 1], ["a"], [0]],
    ["growing after the first read", [3, 10_000_000], ["a", "b", "c"], [0, 1, 2]],
    ["shrinking after the first read", [3, 0], ["a", "b", "c"], [0, 1, 2]],
    ["stable", [3], ["a", "b", "c"], [0, 1, 2]],
  ])("copies exactly the first-read length: %s", (_name, lengths, expected, indexes) => {
    const probe = probeWith(lengths, ["a", "b", "c", "d", "e"]);
    const started = performance.now();
    expect(readArrayLike(probe.source, CAP)).toEqual(expected);
    expect(performance.now() - started).toBeLessThan(FAST_MS);
    expect(probe.lengthReads()).toBe(1);
    expect(probe.indexReads()).toEqual(indexes);
  });

  it("reads each element getter exactly once", () => {
    const reads = [0, 0, 0];
    const items = [0, 1, 2].map((index) => index);
    items.forEach((_value, index) => {
      Object.defineProperty(items, index, { get: () => ++reads[index] });
    });
    expect(readArrayLike(items, CAP)).toEqual([1, 1, 1]);
    expect(reads).toEqual([1, 1, 1]);
  });

  it("propagates a throwing element getter", () => {
    expect(() => readArrayLike(getterThatThrows(), CAP)).toThrow("boom");
  });

  it("is not affected by a getter that shrinks the array while copying", () => {
    const items: unknown[] = [1, 2, 3];
    Object.defineProperty(items, 0, {
      get: () => {
        items.length = 0;
        return "first";
      },
    });
    expect(readArrayLike(items, CAP)).toEqual(["first", undefined, undefined]);
  });

  it("is not affected by a getter that grows the array while copying", () => {
    const items: unknown[] = [1];
    Object.defineProperty(items, 0, {
      get: () => {
        items.length = 1_000_000;
        return "first";
      },
    });
    expect(readArrayLike(items, CAP)).toEqual(["first"]);
  });

  it("turns holes into undefined", () => {
    const holey = new Array<unknown>(3);
    holey[1] = "x";
    expect(readArrayLike(holey, CAP)).toEqual([undefined, "x", undefined]);
  });

  it("copies a subclassed array into a plain array", () => {
    const sub = Subclassed.from([4, 5]);
    const copy = readArrayLike(sub, CAP);
    expect(copy).toEqual([4, 5]);
    expect(copy).not.toBeInstanceOf(Subclassed);
  });

  it("copies a subclass whose constructor lookup throws", () => {
    const hostile = Subclassed.from([7]);
    Object.defineProperty(hostile, "constructor", {
      get: () => {
        throw new Error("constructor read");
      },
    });
    expect(readArrayLike(hostile, CAP)).toEqual([7]);
  });

  it("accepts an empty array and one exactly at the cap", () => {
    expect(readArrayLike([], CAP)).toEqual([]);
    expect(
      readArrayLike(
        Array.from({ length: CAP }, () => 1),
        CAP,
      ),
    ).toHaveLength(CAP);
  });
});
