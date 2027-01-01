import type { Cdp } from "./cdp.ts";
import type { UnitRow } from "./miningPlan.ts";
import { evaluate } from "./page.ts";

const LOCAL_PLAYER = 0;
const UNIT_KIND = 1;

const OWN_UNIT_ROWS = `(() => {
  const e = window.__glintLast.entities;
  return Array.from(e.id, (id, row) => ({ id, def: e.def[row], state: e.state[row], row }))
    .filter(({ row }) => e.owner[row] === ${String(LOCAL_PLAYER)} && e.kind[row] === ${String(UNIT_KIND)})
    .map(({ id, def, state }) => ({ id, def, state }));
})()`;

export async function ownUnitRows(page: Cdp): Promise<UnitRow[]> {
  return ((await evaluate(page, OWN_UNIT_ROWS)) as UnitRow[] | undefined) ?? [];
}
