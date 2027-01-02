import { centreOf, gapSquared } from "./combatReach";
import { hitDamage, type CombatTable } from "./combatTable";
import { EntityKind } from "./defs";
import { toInt } from "./fixed";
import { SpatialHash } from "./spatial";
import { candidatesInReach, indexTarget } from "./targetSearch";
import type { World } from "./world";

const CELL_SIZE = 4;

export type SeenBy = (seat: number, x: number, y: number) => boolean;

export class FoeSearch {
  private readonly foes: SpatialHash;
  private readonly assets = new Map<number, SpatialHash>();
  private readonly threats = new Map<number, boolean>();

  constructor(
    private readonly world: World,
    private readonly table: CombatTable,
    private readonly isSeenBy: SeenBy,
  ) {
    this.foes = new SpatialHash(world.grid.width, world.grid.height, CELL_SIZE);
    this.indexFoes();
  }

  nearestThreat(id: number, centre: { x: number; y: number }, range: number): number {
    const { store } = this.world;
    let best = -1;
    let bestGap = Infinity;
    for (const foe of this.foes.query(centre.x, centre.y, range)) {
      if (!this.isCandidate(foe, id)) continue;
      if (hitDamage(this.table, store.def[id], store.def[foe]) === 0) continue;
      const gap = (store.x[foe] - centre.x) ** 2 + (store.y[foe] - centre.y) ** 2;
      if (gap < bestGap) {
        best = foe;
        bestGap = gap;
      }
    }
    return best;
  }

  private isCandidate(foe: number, id: number): boolean {
    const { store } = this.world;
    const owner = store.owner[id];
    if (store.owner[foe] === owner) return false;
    if (!this.isSeenBy(owner, toInt(store.x[foe]), toInt(store.y[foe]))) return false;
    return this.threatens(foe, owner);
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
    const nearby = candidatesInReach(
      this.assetsOf(owner),
      centreOf(this.world, this.table, foe),
      reach,
      this.table.slack,
    );
    return nearby.some(
      (asset) =>
        hitDamage(this.table, store.def[foe], store.def[asset]) > 0 &&
        gapSquared(this.world, this.table, foe, asset) <= reach * reach,
    );
  }

  private assetsOf(owner: number): SpatialHash {
    const known = this.assets.get(owner);
    if (known) return known;
    const { store, grid } = this.world;
    const index = new SpatialHash(grid.width, grid.height, CELL_SIZE);
    for (const id of store.alive()) {
      if (store.owner[id] === owner) indexTarget(index, this.world, this.table, id);
    }
    this.assets.set(owner, index);
    return index;
  }
}
