import type { FactionDef, UnitDef } from "../data/schema";
import type { QueueItem } from "./production-state";
import { MAX_SUPPLIES, type Player } from "./world";

const PER_MILLE = 1000;

export function scaled(value: number, perMille: number): number {
  return Math.floor((value * perMille) / PER_MILLE);
}

export function modifierOf(faction: FactionDef, key: string): number {
  return faction.modifiers[key] ?? PER_MILLE;
}

export function unitHp(def: UnitDef, faction: FactionDef): number {
  return Math.max(1, scaled(def.hp, modifierOf(faction, "unitHealth")));
}

export function totalProgress(buildTime: number): number {
  return buildTime * PER_MILLE;
}

export function owedAt(item: QueueItem, progress: number): number {
  if (item.total === 0) return item.cost;
  return Math.floor((item.cost * progress) / item.total);
}

export function credit(player: Player, amount: number): void {
  player.supplies = Math.min(MAX_SUPPLIES, player.supplies + amount);
}
