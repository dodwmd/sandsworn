import type { Cdp } from "./cdp.ts";
import { evaluate } from "./page.ts";

const LOCAL_PLAYER = 0;
const UNIT_KIND = 1;

export interface UnitRow {
  readonly id: number;
  readonly def: number;
}

const OWN_UNIT_ROWS = `(() => {
  const e = window.__glintLast.entities;
  return Array.from(e.id, (id, row) => ({ id, def: e.def[row], row }))
    .filter(({ row }) => e.owner[row] === ${String(LOCAL_PLAYER)} && e.kind[row] === ${String(UNIT_KIND)})
    .map(({ id, def }) => ({ id, def }));
})()`;

export function harvestersAmong(
  units: readonly UnitRow[],
  harvesterDefs: readonly number[],
): number[] {
  return units.filter(({ def }) => harvesterDefs.includes(def)).map(({ id }) => id);
}

export async function ownUnitRows(page: Cdp): Promise<UnitRow[]> {
  return ((await evaluate(page, OWN_UNIT_ROWS)) as UnitRow[] | undefined) ?? [];
}

export async function harvesterDefs(page: Cdp): Promise<number[]> {
  const seen = (await evaluate(page, "Object.keys(window.__harvesterDefs ?? {})")) as string[];
  return seen.map(Number);
}

export async function ownHarvesters(page: Cdp): Promise<number[]> {
  return harvestersAmong(await ownUnitRows(page), await harvesterDefs(page));
}
