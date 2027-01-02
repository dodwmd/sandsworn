import type { StructureDef } from "../data/schema";
import { TICKS_PER_SECOND } from "../shared/tickRate";
import type { RejectReason } from "./commands";
import { playerOf, type ProductionContext } from "./production-context";
import { committedSupplies } from "./production-queue";
import { isCurrentProducer } from "./production-sweep";
import type { RepairState } from "./production-state";
import type { World } from "./world";

const PERCENT = 100;

function structureDefOf(ctx: ProductionContext, id: number): StructureDef | undefined {
  return ctx.defs.structureAt(ctx.world.store.def[id]);
}

export function toggleRepair(ctx: ProductionContext, structureId: number): RejectReason | null {
  const { store, production } = ctx.world;
  const def = structureDefOf(ctx, structureId);
  if (!def) return "invalidTarget";
  if (production.repair.delete(structureId)) return null;
  if (store.hp[structureId] >= def.hp) return "fullHealth";
  production.repair.set(structureId, { gen: store.gen[structureId], credit: 0, paused: false });
  return null;
}

function hpGainAt(tick: number, perSecond: number): number {
  const reached = (ticks: number): number => Math.floor((perSecond * ticks) / TICKS_PER_SECOND);
  return reached(tick + 1) - reached(tick);
}

function repairStep(ctx: ProductionContext, id: number, state: RepairState): boolean {
  const { world, rules } = ctx;
  const def = structureDefOf(ctx, id);
  const player = playerOf(world, world.store.owner[id]);
  if (!def || !player) return false;
  const gain = Math.min(def.hp - world.store.hp[id], hpGainAt(world.tick, rules.repairHpPerSecond));
  const owed = def.cost * rules.repairCostPercent * gain;
  const unit = PERCENT * def.hp;
  const charge = Math.max(0, Math.ceil((owed - state.credit) / unit));
  state.paused = charge > player.supplies - committedSupplies(world, player.id);
  if (state.paused) return true;
  player.supplies -= charge;
  state.credit += charge * unit - owed;
  world.store.hp[id] += gain;
  return world.store.hp[id] < def.hp;
}

export function runRepairs(ctx: ProductionContext): void {
  const { repair } = ctx.world.production;
  for (const [id, state] of repair) {
    const running = isCurrentProducer(ctx.world, id, state.gen) && repairStep(ctx, id, state);
    if (!running) repair.delete(id);
  }
}

export interface OwnedRepair {
  readonly structure: number;
  readonly paused: boolean;
}

export function repairsOf(world: World, player: number): OwnedRepair[] {
  return [...world.production.repair]
    .sort(([a], [b]) => a - b)
    .filter(
      ([id, state]) => world.store.owner[id] === player && isCurrentProducer(world, id, state.gen),
    )
    .map(([structure, state]) => ({ structure, paused: state.paused }));
}
