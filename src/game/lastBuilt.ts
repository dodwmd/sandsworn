export interface LastBuilt {
  observe(ownUnitIds: readonly number[]): void;
  latest(): number | undefined;
}

export function createLastBuilt(): LastBuilt {
  let known: ReadonlySet<number> | undefined;
  let newest: number | undefined;
  return {
    observe(ids) {
      const arrived = known ? ids.filter((id) => !known?.has(id)) : [];
      known = new Set(ids);
      if (arrived.length > 0) newest = Math.max(...arrived);
      else if (newest !== undefined && !known.has(newest)) newest = undefined;
    },
    latest: () => newest,
  };
}
