import { z } from "zod";
import { MAX_DAMAGE_MULTIPLIER } from "./limits";
import { ArmourClassSchema, DamageTypeSchema } from "./schema";

/*
 * Damage multipliers shared by every faction, indexed by damage type then armour class.
 * Each value is an integer per-mille: 1000 deals full damage, 500 half, 0 none.
 */
const multiplier = z.number().int().min(0).max(MAX_DAMAGE_MULTIPLIER);
const DamageMultipliersSchema = z.record(DamageTypeSchema, z.record(ArmourClassSchema, multiplier));

export type DamageMultipliers = z.infer<typeof DamageMultipliersSchema>;

export function loadDamageMultipliers(raw: unknown): DamageMultipliers {
  const result = DamageMultipliersSchema.safeParse(raw);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => issue.message).join("; ");
  throw new Error(`Invalid damage multipliers: ${details}`);
}
