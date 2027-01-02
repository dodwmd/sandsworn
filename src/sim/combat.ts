import { MAX_HP } from "../data/limits";
import { Outcome } from "./battle";
import { ONE } from "./fixed";
import { centreOf, gapSquared } from "./combatReach";
import { hitDamage, type CombatTable } from "./combatTable";
import { isSameEntity, targetRefOf } from "./entityRef";
import { Order } from "./orderState";
import { noteEngagement } from "./engagement";
import { SpatialHash } from "./spatial";
import { candidatesInReach, indexTarget } from "./targetSearch";
import type { Sim } from "./tick";
import { despawnEntity, siteOf, type World } from "./world";
import { AlertThrottle } from "./alertThrottle";
import { sinkWyrm } from "./wyrm/wyrmSubmerge";
import { EntityKind } from "./defs";

const CELL_SIZE = 4;
const NO_TARGET = -1;

function acquiresOwnTargets(order: number): boolean {
  return order === Order.Idle || order === Order.Hold || order === Order.AttackMove;
}

function sideOf(owner: number, sides: number): number {
  return owner < 0 ? sides - 1 : owner;
}

interface CombatState {
  readonly indexes: readonly SpatialHash[];
  readonly pending: Int32Array;
  readonly alerts: AlertThrottle;
}

class CombatPass {
  private readonly indexes: readonly SpatialHash[];
  private readonly pending: Int32Array;
  private readonly alerts: AlertThrottle;

  constructor(
    private readonly world: World,
    private readonly table: CombatTable,
    state: CombatState,
  ) {
    ({ indexes: this.indexes, pending: this.pending, alerts: this.alerts } = state);
  }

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
      const index = this.indexes[sideOf(store.owner[id], this.indexes.length)];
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
    this.announceShot(id, target);
  }

  private announceShot(shooter: number, target: number): void {
    const from = centreOf(this.world, this.table, shooter);
    const to = centreOf(this.world, this.table, target);
    this.world.events.push({
      type: "unitFired",
      id: shooter,
      owner: this.world.store.owner[shooter],
      x: from.x / ONE,
      y: from.y / ONE,
      targetX: to.x / ONE,
      targetY: to.y / ONE,
    });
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
    if (!store.isAlive(target) || !this.isAttackable(target)) return false;
    if (store.carriedBy[target] >= 0) return false;
    if (store.owner[target] === store.owner[attacker]) return false;
    return hitDamage(this.table, store.def[attacker], store.def[target]) > 0;
  }

  private isAttackable(target: number): boolean {
    const { store } = this.world;
    return store.owner[target] >= 0 || this.table.wyrmSubmergeTicks[store.def[target]] >= 0;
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
      if (side === owner || index.isEmpty) return;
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
      else this.alertOwner(id);
    }
  }

  private alertOwner(id: number): void {
    const { store, events, tick } = this.world;
    if (store.owner[id] < 0 || !this.alerts.take(id, store.gen[id], tick)) return;
    const structure = store.kind[id] === EntityKind.structure;
    events.push({ type: "assetAttacked", id, structure, ...siteOf(this.world, id) });
  }

  private destroy(id: number): void {
    const { store } = this.world;
    if (store.kind[id] === EntityKind.structure) this.destroyStructure(id);
    else this.destroyUnit(id);
  }

  private destroyStructure(id: number): void {
    const { store, events } = this.world;
    const { width, height } = this.table;
    const footprint = { w: width[store.def[id]], h: height[store.def[id]] };
    events.push({ type: "structureDestroyed", id, ...footprint, ...siteOf(this.world, id) });
    despawnEntity(this.world, id);
  }

  private destroyUnit(id: number): void {
    const revival = this.revivalOf(id);
    this.world.events.push({ type: "unitDied", id, ...siteOf(this.world, id) });
    if (revival) sinkWyrm(this.world, id, revival);
    else despawnEntity(this.world, id);
  }

  private revivalOf(id: number): { hp: number; submergeTicks: number } | undefined {
    const def = this.world.store.def[id];
    const submergeTicks = this.table.wyrmSubmergeTicks[def];
    return submergeTicks < 0 ? undefined : { hp: this.table.maxHp[def], submergeTicks };
  }

  private releaseDeadTargets(): void {
    const { store } = this.world;
    for (const id of store.alive()) {
      if (store.order[id] === Order.Attack && !isSameEntity(store, targetRefOf(store, id)))
        this.dropOrder(id);
    }
  }
}

export function installCombat(sim: Sim, table: CombatTable, alertCooldownTicks: number): void {
  const { world } = sim;
  const sides = world.players.length + 1;
  const indexes = Array.from(
    { length: sides },
    () => new SpatialHash(world.grid.width, world.grid.height, CELL_SIZE),
  );
  const pending = new Int32Array(world.store.capacity);
  const alerts = new AlertThrottle(world.store.capacity, alertCooldownTicks);
  sim.systems.push((current) => {
    if (current.battle.outcome === Outcome.Running)
      new CombatPass(current, table, { indexes, pending, alerts }).run();
  });
}
