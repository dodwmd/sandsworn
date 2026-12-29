import type { UnitChanges } from "../ui/unitChanges";

export interface LastBuilt {
  observe(changes: UnitChanges): void;
  latest(): number | undefined;
}

export function createLastBuilt(): LastBuilt {
  let known: ReadonlySet<number> | undefined;
  let newest: number | undefined;
  return {
    observe({ present, died }) {
      const before = known && new Set([...known].filter((id) => !died.includes(id)));
      const arrived = before ? present.filter((id) => !before.has(id)) : [];
      known = new Set(present);
      if (newest !== undefined && (died.includes(newest) || !known.has(newest))) newest = undefined;
      if (arrived.length > 0) newest = Math.max(...arrived);
    },
    latest: () => newest,
  };
}
