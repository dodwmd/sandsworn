import { Outcome } from "./battle";
import { centreOf, gapSquared } from "./combatReach";
import { hitDamage, type CombatTable } from "./combatTable";
import { Order } from "./orderState";
import { SpatialHash } from "./spatial";
import type { Sim } from "./tick";
import { despawnEntity, type World } from "./world";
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
    private readonly index: SpatialHash,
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
    this.index.clear();
    for (const id of store.alive()) {
      if (store.owner[id] >= 0) this.index.insert(id, store.x[id], store.y[id]);
    }
  }

  private engage(id: number): void {
    const { store } = this.world;
    const def = store.def[id];
    if (this.table.cooldown[def] === 0 || store.owner[id] < 0) return;
    if (store.cooldown[id] > 0) store.cooldown[id]--;
    if (store.cooldown[id] > 0) return;
    const target = this.targetOf(id);
    if (target === NO_TARGET) return;
    this.pending[target] += hitDamage(this.table, def, store.def[target]);
    store.cooldown[id] = this.table.cooldown[def];
  }

  private targetOf(id: number): number {
    const { store } = this.world;
    if (store.order[id] === Order.Attack) {
      const ordered = store.targetId[id];
      if (this.canHit(id, ordered)) return this.inReach(id, ordered) ? ordered : NO_TARGET;
      this.dropOrder(id);
    }
    return acquiresOwnTargets(store.order[id]) ? this.acquire(id) : NO_TARGET;
  }

  private canHit(attacker: number, target: number): boolean {
    const { store } = this.world;
    if (!store.isAlive(target) || store.owner[target] < 0) return false;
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
    for (const target of this.index.query(centre.x, centre.y, reach + this.table.slack)) {
      if (!this.canHit(attacker, target)) continue;
      const gap = gapSquared(this.world, this.table, attacker, target);
      if (gap <= reach * reach && gap < bestGap) {
        best = target;
        bestGap = gap;
      }
    }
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
    const type =
      this.world.store.kind[id] === EntityKind.structure ? "structureDestroyed" : "unitDied";
    this.world.events.push({ type, id });
    despawnEntity(this.world, id);
  }

  private releaseDeadTargets(): void {
    const { store } = this.world;
    for (const id of store.alive()) {
      if (store.order[id] === Order.Attack && !store.isAlive(store.targetId[id]))
        this.dropOrder(id);
    }
  }
}

export function installCombat(sim: Sim, table: CombatTable): void {
  const { world } = sim;
  const index = new SpatialHash(world.grid.width, world.grid.height, CELL_SIZE);
  const pending = new Int32Array(world.store.capacity);
  sim.systems.push((current) => {
    if (current.battle.outcome === Outcome.Running)
      new CombatPass(current, table, index, pending).run();
  });
}
