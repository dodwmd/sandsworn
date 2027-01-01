import type { DefLookup, DefTables } from "./defs";
import { ONE, THOUSANDTHS_PER_TILE } from "./fixed";

export function defSpeedTable(
  tables: Pick<DefTables, "structures" | "units">,
  defs: DefLookup,
): Int32Array {
  const count = tables.structures.size + tables.units.size;
  return Int32Array.from({ length: count }, (_, index) =>
    Math.floor(((defs.unitAt(index)?.speed ?? 0) * ONE) / THOUSANDTHS_PER_TILE),
  );
}
