export interface BoundedProbe {
  source: ArrayLike<unknown>;
  lengthReads: () => number;
  indexReads: () => number[];
  budgetExceeded: () => boolean;
}

const INDEX_KEY = /^\d+$/;

function indexOf(key: string | symbol): number | undefined {
  return typeof key === "string" && INDEX_KEY.test(key) ? Number(key) : undefined;
}

export function boundedProbe(
  items: unknown[],
  lengths: unknown[],
  indexBudget: number,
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
  const source = new Proxy(items, {
    get(target, key, receiver): unknown {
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
