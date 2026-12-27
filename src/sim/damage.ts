import type { DamageMultipliers } from "../data/damageMultipliers";
import type { UnitDef, WeaponDef } from "../data/schema";

function entry<T>(table: Readonly<Record<string, T>>, key: string, what: string): T {
  if (!Object.hasOwn(table, key)) throw new RangeError(`unknown ${what} '${key}'`);
  return table[key];
}

export function damageMultiplier(
  table: DamageMultipliers,
  damageType: WeaponDef["damageType"],
  armour: UnitDef["armour"],
): number {
  const row = entry<Readonly<Record<string, number>>>(table, damageType, "damage type");
  return entry(row, armour, "armour class");
}

const PER_MILLE = 1000;

/** floor(damage x multiplier / 1000); a positive hit on a vulnerable target deals at least 1. */
export function scaledDamage(damage: number, multiplier: number): number {
  if (damage <= 0 || multiplier <= 0) return 0;
  return Math.max(1, Math.floor((damage * multiplier) / PER_MILLE));
}
