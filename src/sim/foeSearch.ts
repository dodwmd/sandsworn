import { gapSquared } from "./combatReach";
import { hitDamage, type CombatTable } from "./combatTable";
import { EntityKind } from "./defs";
import { SpatialHash } from "./spatial";
import type { World } from "./world";

const CELL_SIZE = 4;

export class FoeSearch {
  private readonly foes: SpatialHash;
  private readonly threats = new Map<number, boolean>();

  constructor(
    private readonly world: World,
    private readonly table: CombatTable,
  ) {
    this.foes = new SpatialHash(world.grid.width, world.grid.height, CELL_SIZE);
    this.indexFoes();
  }

  nearestThreat(id: number, centre: { x: number; y: number }, range: number): number {
    const { store } = this.world;
    let best = -1;
    let bestGap = Infinity;
    for (const foe of this.foes.query(centre.x, centre.y, range)) {
      if (store.owner[foe] === store.owner[id] || !this.threatens(foe, store.owner[id])) continue;
      if (hitDamage(this.table, store.def[id], store.def[foe]) === 0) continue;
      const gap = (store.x[foe] - centre.x) ** 2 + (store.y[foe] - centre.y) ** 2;
      if (gap < bestGap) {
        best = foe;
        bestGap = gap;
      }
    }
    return best;
  }

  private indexFoes(): void {
    const { store } = this.world;
    for (const id of store.alive()) {
      if (store.kind[id] === EntityKind.unit && store.owner[id] >= 0 && store.carriedBy[id] < 0)
        this.foes.insert(id, store.x[id], store.y[id]);
    }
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
}
