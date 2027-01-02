import type { IdleResponseRules } from "../data/rules";
import { gapSquared } from "./combatReach";
import { hitDamage, type CombatTable } from "./combatTable";
import { EntityKind } from "./defs";
import { ONE, THOUSANDTHS_PER_TILE, toInt } from "./fixed";
import { isGroundBody, type GroundView } from "./fliers";
import { assignDistinctGoals } from "./goals";
import { Order } from "./orderState";
import { resetOrder } from "./orders";
import { SpatialHash } from "./spatial";
import type { Sim } from "./tick";
import type { World } from "./world";

const CELL_SIZE = 4;

function isArmedIdleWalker(
  world: World,
  table: CombatTable,
  ground: GroundView,
  id: number,
): boolean {
  const { store } = world;
  return (
    store.kind[id] === EntityKind.unit &&
    store.owner[id] >= 0 &&
    store.order[id] === Order.Idle &&
    table.cooldown[store.def[id]] > 0 &&
    isGroundBody(store, ground.isFlier, id)
  );
}

class IdleResponsePass {
  private readonly range: number;
  private readonly foes: SpatialHash;
  private readonly threats = new Map<number, boolean>();

  constructor(
    private readonly world: World,
    private readonly table: CombatTable,
    private readonly ground: GroundView,
    rules: IdleResponseRules,
  ) {
    this.range = Math.floor((rules.range * ONE) / THOUSANDTHS_PER_TILE);
    this.foes = new SpatialHash(world.grid.width, world.grid.height, CELL_SIZE);
  }

  run(): void {
    this.indexFoes();
    const responders = new Map<number, number[]>();
    for (const id of this.world.store.alive()) {
      const foe = isArmedIdleWalker(this.world, this.table, this.ground, id)
        ? this.nearestFoe(id)
        : -1;
      if (foe >= 0) responders.set(foe, [...(responders.get(foe) ?? []), id]);
    }
    for (const [foe, ids] of responders) this.sendTo(foe, ids);
  }

  private indexFoes(): void {
    const { store } = this.world;
    this.foes.clear();
    for (const id of store.alive()) {
      if (store.kind[id] === EntityKind.unit && store.owner[id] >= 0 && store.carriedBy[id] < 0)
        this.foes.insert(id, store.x[id], store.y[id]);
    }
  }

  private nearestFoe(id: number): number {
    const { store } = this.world;
    let best = -1;
    let bestGap = Infinity;
    for (const foe of this.foes.query(store.x[id], store.y[id], this.range)) {
      if (store.owner[foe] === store.owner[id] || !this.threatens(foe, store.owner[id])) continue;
      if (hitDamage(this.table, store.def[id], store.def[foe]) === 0) continue;
      const gap = (store.x[foe] - store.x[id]) ** 2 + (store.y[foe] - store.y[id]) ** 2;
      if (gap < bestGap) {
        best = foe;
        bestGap = gap;
      }
    }
    return best;
  }

  private threatens(foe: number, owner: number): boolean {
    const key = foe * (this.world.players.length + 1) + owner;
    const known = this.threats.get(key);
    if (known !== undefined) return known;
    const found = this.reachesAssetOf(foe, owner);
    this.threats.set(key, found);
    return found;
  }

  private reachesAssetOf(foe: number, owner: number): boolean {
    const { store } = this.world;
    const reach = this.table.range[store.def[foe]];
    if (this.table.cooldown[store.def[foe]] === 0) return false;
    for (const asset of store.alive()) {
      if (store.owner[asset] !== owner) continue;
      if (hitDamage(this.table, store.def[foe], store.def[asset]) === 0) continue;
      if (gapSquared(this.world, this.table, foe, asset) <= reach * reach) return true;
    }
    return false;
  }

  private sendTo(foe: number, ids: readonly number[]): void {
    const { store } = this.world;
    const spot = { x: toInt(store.x[foe]), y: toInt(store.y[foe]) };
    for (const id of ids) {
      resetOrder(this.world, id, Order.AttackMove);
      store.destX[id] = spot.x;
      store.destY[id] = spot.y;
    }
    assignDistinctGoals(this.world, ids, spot, this.ground.footprints);
  }
}

export function installIdleResponse(
  sim: Sim,
  table: CombatTable,
  rules: IdleResponseRules,
  ground: GroundView,
): void {
  sim.systems.push((current: World) => {
    if (current.tick % rules.scanTicks !== 0) return;
    new IdleResponsePass(current, table, ground, rules).run();
  });
}
