import type { DefLookup, DefTables } from "./defs";
import { ONE } from "./fixed";

const THOUSANDTHS = 1000;

export function defSpeedTable(
  tables: Pick<DefTables, "structures" | "units">,
  defs: DefLookup,
): Int32Array {
  const count = tables.structures.size + tables.units.size;
  return Int32Array.from({ length: count }, (_, index) =>
    Math.floor(((defs.unitAt(index)?.speed ?? 0) * ONE) / THOUSANDTHS),
  );
}
