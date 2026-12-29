import type { Point } from "../ai/types";
import { EntityKind } from "./defs";
import { surroundings } from "./economyDock";
import { toInt } from "./fixed";
import { entityFootprint, type Footprint } from "./footprints";
import { neighbours, structureTiles, type Scene } from "./structureGrid";

interface Dock {
  readonly origin: Point;
  readonly size: Footprint;
}

type IsBlocked = (index: number) => boolean;

export function tilesAt(scene: Scene, origin: Point, size: Footprint): number[] {
  const { grid } = scene.world;
  const tiles: number[] = [];
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      tiles.push(grid.idx(origin.x + dx, origin.y + dy));
    }
  }
  return tiles;
}

function ringOf(scene: Scene, { origin, size }: Dock): number[] {
  const { grid } = scene.world;
  const own = new Set(tilesAt(scene, origin, size));
  return surroundings(origin, size)
    .filter(({ x, y }) => grid.inBounds(x, y))
    .map(({ x, y }) => grid.idx(x, y))
    .filter((index) => !own.has(index));
}

function hasExit(scene: Scene, dock: Dock, isBlocked: IsBlocked): boolean {
  const queue = ringOf(scene, dock).filter((index) => !isBlocked(index));
  const seen = new Set(queue);
  for (const index of queue) {
    if (scene.world.grid.slabs[index] === 0) return true;
    for (const next of neighbours(scene, index)) {
      if (seen.has(next) || isBlocked(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

function isRefinery(scene: Scene, defId: string): boolean {
  return scene.defs.structure(defId)?.def.function === "refinery";
}

function builtDocks(scene: Scene, player: number): Dock[] {
  const { store } = scene.world;
  return [...store.alive()]
    .filter((id) => store.kind[id] === EntityKind.structure && store.owner[id] === player)
    .filter((id) => scene.defs.structureAt(store.def[id])?.function === "refinery")
    .map((id) => ({
      origin: { x: toInt(store.x[id]), y: toInt(store.y[id]) },
      size: entityFootprint(scene.defs, store, id),
    }));
}

/**
 * Keeps a seat's refineries usable: a new structure may not leave the dock ring of a refinery
 * without a free way out onto open ground. A ring that is already shut in is left alone.
 */
export class DockRing {
  private readonly blocked: Set<number>;
  private readonly docks: Dock[];

  constructor(
    private readonly scene: Scene,
    player: number,
  ) {
    this.blocked = new Set(structureTiles(scene, () => true));
    this.docks = builtDocks(scene, player).filter((dock) =>
      hasExit(scene, dock, (index) => this.blocked.has(index)),
    );
  }

  keepsDocksOpen(defId: string, site: Point, footprint: Footprint): boolean {
    const covered = new Set(tilesAt(this.scene, site, footprint));
    const isBlocked: IsBlocked = (index) => this.blocked.has(index) || covered.has(index);
    const asDock: Dock[] = isRefinery(this.scene, defId) ? [{ origin: site, size: footprint }] : [];
    return [...this.docks, ...asDock].every((dock) => hasExit(this.scene, dock, isBlocked));
  }

  claim(defId: string, site: Point, footprint: Footprint): void {
    for (const index of tilesAt(this.scene, site, footprint)) this.blocked.add(index);
    if (isRefinery(this.scene, defId)) this.docks.push({ origin: site, size: footprint });
  }
}
