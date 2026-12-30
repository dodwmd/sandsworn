import { isFlierClass } from "./fliers";
import type { DamageMultipliers } from "../data/damageMultipliers";
import type { StructureDef, UnitDef, WeaponDef } from "../data/schema";
import { damageMultiplier, scaledDamage } from "./damage";
import { defsInIndexOrder, type DefTables, type OrderedDef } from "./defs";
import { ONE, fromInt, fsqrt } from "./fixed";

type WeaponTarget = WeaponDef["targets"][number];
type Entry = OrderedDef<StructureDef, UnitDef>;

const THOUSANDTHS_PER_TILE = 1000;
const UNIT_FOOTPRINT = { w: 1, h: 1 };

export interface CombatTable {
  readonly defCount: number;
  readonly range: Float64Array;
  readonly cooldown: Int32Array;
  readonly maxHp: Int32Array;
  readonly wyrmSubmergeTicks: Int32Array;
  readonly width: Int32Array;
  readonly height: Int32Array;
  readonly hits: Int32Array;
  readonly slack: number;
}

function categoryOf({ kind, def }: Entry): WeaponTarget {
  if (kind === "structure") return "structure";
  return isFlierClass(def.class) ? "air" : "ground";
}

function hitAgainst(multipliers: DamageMultipliers, attacker: Entry, target: Entry): number {
  const { weapon } = attacker.def;
  const category = categoryOf(target);
  if (!weapon?.targets.includes(category)) return 0;
  const multiplier = damageMultiplier(multipliers, weapon.damageType, target.def.armour);
  return scaledDamage(weapon.damage, multiplier);
}

function hitMatrix(multipliers: DamageMultipliers, entries: readonly Entry[]): Int32Array {
  const count = entries.length;
  const hits = new Int32Array(count * count);
  entries.forEach((attacker, a) => {
    entries.forEach((target, t) => {
      hits[a * count + t] = hitAgainst(multipliers, attacker, target);
    });
  });
  return hits;
}

function fixedRange(weapon: WeaponDef | undefined): number {
  return weapon ? Math.floor((weapon.range * ONE) / THOUSANDTHS_PER_TILE) : 0;
}

function footprintOf({ kind, def }: Entry): { w: number; h: number } {
  return kind === "structure" ? def.footprint : UNIT_FOOTPRINT;
}

function halfDiagonal(entries: readonly Entry[]): number {
  const squares = entries.map((entry) => {
    const { w, h } = footprintOf(entry);
    return w * w + h * h;
  });
  return (fsqrt(fromInt(Math.max(...squares))) >> 1) + 1;
}

const NOT_A_WYRM = -1;

function wyrmSubmergeTicksOf({ kind, def }: Entry): number {
  return kind === "unit" ? (def.wyrm?.submergeTicks ?? NOT_A_WYRM) : NOT_A_WYRM;
}

export function combatTable(
  source: Pick<DefTables, "structures" | "units">,
  multipliers: DamageMultipliers,
): CombatTable {
  const entries = defsInIndexOrder(source.structures, source.units);
  return {
    defCount: entries.length,
    range: Float64Array.from(entries, ({ def }) => fixedRange(def.weapon)),
    cooldown: Int32Array.from(entries, ({ def }) => def.weapon?.cooldown ?? 0),
    maxHp: Int32Array.from(entries, ({ def }) => def.hp),
    wyrmSubmergeTicks: Int32Array.from(entries, wyrmSubmergeTicksOf),
    width: Int32Array.from(entries, (entry) => footprintOf(entry).w),
    height: Int32Array.from(entries, (entry) => footprintOf(entry).h),
    hits: hitMatrix(multipliers, entries),
    slack: halfDiagonal(entries),
  };
}

export function hitDamage(table: CombatTable, attackerDef: number, targetDef: number): number {
  const { defCount } = table;
  const inTable = (def: number): boolean => def >= 0 && def < defCount;
  if (!inTable(attackerDef) || !inTable(targetDef)) {
    throw new RangeError(
      `no combat entry for defs ${String(attackerDef)} and ${String(targetDef)}`,
    );
  }
  return table.hits[attackerDef * defCount + targetDef];
}
