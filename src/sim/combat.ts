import { MAX_HP } from "../data/limits";
import { Outcome } from "./battle";
import { centreOf, gapSquared } from "./combatReach";
import { hitDamage, type CombatTable } from "./combatTable";
import { isSameEntity, targetRefOf } from "./entityRef";
import { Order } from "./orderState";
import { noteEngagement } from "./engagement";
import { SpatialHash } from "./spatial";
import { candidatesInReach, indexTarget } from "./targetSearch";
import type { Sim } from "./tick";
import { despawnEntity, siteOf, type World } from "./world";
import { EntityKind } from "./defs";

const CELL_SIZE = 4;
const NO_TARGET = -1;

function acquiresOwnTargets(order: number): boolean {
  return order === Order.Idle || order === Order.Hold || order === Order.AttackMove;
}

class CombatPass {
  constructor(
    private readonly world: World,
    private readonly table: CombatTable,
    private readonly indexes: readonly SpatialHash[],
    private readonly pending: Int32Array,
  ) {}

  run(): void {
    this.indexTargets();
    for (const id of this.world.store.alive()) this.engage(id);
    this.applyDamage();
    this.releaseDeadTargets();
  }

  private indexTargets(): void {
    const { store } = this.world;
    for (const index of this.indexes) index.clear();
    for (const id of store.alive()) {
      const index = this.indexes[store.owner[id]] as SpatialHash | undefined;
      if (!index) continue;
      indexTarget(index, this.world, this.table, id);
    }
  }

  private engage(id: number): void {
    const { store } = this.world;
    const def = store.def[id];
    if (this.table.cooldown[def] === 0 || store.owner[id] < 0 || store.carriedBy[id] >= 0) return;
    if (store.cooldown[id] > 0) store.cooldown[id]--;
    if (store.cooldown[id] > 0) return;
    const target = this.targetOf(id);
    if (target === NO_TARGET) return;
    const hit = hitDamage(this.table, def, store.def[target]);
    this.pending[target] = Math.min(this.pending[target] + hit, MAX_HP);
    store.cooldown[id] = this.table.cooldown[def];
    noteEngagement(this.world, id, target);
  }

  private targetOf(id: number): number {
    const { store } = this.world;
    if (store.order[id] === Order.Attack) {
      const ordered = store.targetId[id];
      if (isSameEntity(store, targetRefOf(store, id)) && this.canHit(id, ordered))
        return this.inReach(id, ordered) ? ordered : NO_TARGET;
      this.dropOrder(id);
    }
    return acquiresOwnTargets(store.order[id]) ? this.acquire(id) : NO_TARGET;
  }

  private canHit(attacker: number, target: number): boolean {
    const { store } = this.world;
    if (!store.isAlive(target) || store.owner[target] < 0) return false;
    if (store.carriedBy[target] >= 0) return false;
    if (store.owner[target] === store.owner[attacker]) return false;
    return hitDamage(this.table, store.def[attacker], store.def[target]) > 0;
  }

  private inReach(attacker: number, target: number): boolean {
    const reach = this.table.range[this.world.store.def[attacker]];
    return gapSquared(this.world, this.table, attacker, target) <= reach * reach;
  }

  private acquire(attacker: number): number {
    const reach = this.table.range[this.world.store.def[attacker]];
    const centre = centreOf(this.world, this.table, attacker);
    let best = NO_TARGET;
    let bestGap = Infinity;
    const owner = this.world.store.owner[attacker];
    this.indexes.forEach((index, side) => {
      if (side === owner) return;
      for (const target of candidatesInReach(index, centre, reach, this.table.slack)) {
        if (!this.canHit(attacker, target)) continue;
        const gap = gapSquared(this.world, this.table, attacker, target);
        const closer = gap < bestGap || (gap === bestGap && target < best);
        if (gap <= reach * reach && closer) {
          best = target;
          bestGap = gap;
        }
      }
    });
    return best;
  }

  private dropOrder(id: number): void {
    this.world.store.order[id] = Order.Idle;
    this.world.store.targetId[id] = NO_TARGET;
  }

  private applyDamage(): void {
    const { store } = this.world;
    for (const id of store.alive()) {
      if (this.pending[id] === 0) continue;
      store.hp[id] -= this.pending[id];
      this.pending[id] = 0;
      if (store.hp[id] <= 0) this.destroy(id);
    }
  }

  private destroy(id: number): void {
    const { store, events } = this.world;
    const site = siteOf(this.world, id);
    if (store.kind[id] === EntityKind.structure) {
      const { width, height } = this.table;
      events.push({
        type: "structureDestroyed",
        id,
        w: width[store.def[id]],
        h: height[store.def[id]],
        ...site,
      });
    } else {
      events.push({ type: "unitDied", id, ...site });
    }
    despawnEntity(this.world, id);
  }

  private releaseDeadTargets(): void {
    const { store } = this.world;
    for (const id of store.alive()) {
      if (store.order[id] === Order.Attack && !isSameEntity(store, targetRefOf(store, id)))
        this.dropOrder(id);
    }
  }
}

export function installCombat(sim: Sim, table: CombatTable): void {
  const { world } = sim;
  const indexes = world.players.map(
    () => new SpatialHash(world.grid.width, world.grid.height, CELL_SIZE),
  );
  const pending = new Int32Array(world.store.capacity);
  sim.systems.push((current) => {
    if (current.battle.outcome === Outcome.Running)
      new CombatPass(current, table, indexes, pending).run();
  });
}
