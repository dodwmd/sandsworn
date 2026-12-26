export interface BoundedProbe {
  source: unknown[];
  lengthReads: () => number;
  indexReads: () => number[];
  budgetExceeded: () => boolean;
}

const INDEX_KEY = /^\d+$/;

function indexOf(key: string | symbol): number | undefined {
  return typeof key === "string" && INDEX_KEY.test(key) ? Number(key) : undefined;
}

export interface ProbeOptions {
  endlessIterator?: boolean;
  iteratorItems?: unknown[];
}

export function boundedProbe(
  items: unknown[],
  lengths: unknown[],
  indexBudget: number,
  options: ProbeOptions = {},
): BoundedProbe {
  let lengthReads = 0;
  let exceeded = false;
  const indexReads: number[] = [];
  const touch = (key: string | symbol): number | undefined => {
    const index = indexOf(key);
    if (index === undefined) return undefined;
    indexReads.push(index);
    if (indexReads.length > indexBudget) {
      exceeded = true;
      throw new Error(`index budget of ${String(indexBudget)} exceeded: unbounded copy`);
    }
    return index;
  };
  const yielded = options.iteratorItems ?? items;
  const countingIterator = (): Iterator<unknown> => {
    let steps = 0;
    return {
      next: (): IteratorResult<unknown> => {
        steps += 1;
        if (steps > indexBudget) {
          exceeded = true;
          throw new Error(`iterator budget of ${String(indexBudget)} exceeded: unbounded copy`);
        }
        const done = !options.endlessIterator && steps > yielded.length;
        return { done, value: yielded[steps - 1] } as IteratorResult<unknown>;
      },
    };
  };
  const source = new Proxy(items, {
    get(target, key, receiver): unknown {
      if (key === Symbol.iterator) return countingIterator.bind(null);
      if (key === "length") return lengths[Math.min(lengthReads++, lengths.length - 1)];
      touch(key);
      return Reflect.get(target, key, receiver) as unknown;
    },
    has(target, key): boolean {
      touch(key);
      return Reflect.has(target, key);
    },
    getOwnPropertyDescriptor(target, key): PropertyDescriptor | undefined {
      touch(key);
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    ownKeys(): never {
      exceeded = true;
      throw new Error("ownKeys enumeration: unbounded copy");
    },
  });
  return {
    source,
    lengthReads: () => lengthReads,
    indexReads: () => indexReads,
    budgetExceeded: () => exceeded,
  };
}
