import type { Point } from "../ai/types";
import { EntityKind } from "./defs";
import { surroundings } from "./economyDock";
import { neighbours, placementArea, structureTiles } from "./enemyAiArea";
import type { PlacementSpace } from "./enemyAiSites";
import type { AiView } from "./enemyAiView";
import { toInt } from "./fixed";
import { entityFootprint, type Footprint } from "./footprints";

interface Dock {
  readonly origin: Point;
  readonly size: Footprint;
}

type IsBlocked = (index: number) => boolean;

function tilesAt(view: AiView, origin: Point, size: Footprint): number[] {
  const { grid } = view.world;
  const tiles: number[] = [];
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      tiles.push(grid.idx(origin.x + dx, origin.y + dy));
    }
  }
  return tiles;
}

function ringOf(view: AiView, { origin, size }: Dock): number[] {
  const { grid } = view.world;
  const own = new Set(tilesAt(view, origin, size));
  return surroundings(origin, size)
    .filter(({ x, y }) => grid.inBounds(x, y))
    .map(({ x, y }) => grid.idx(x, y))
    .filter((index) => !own.has(index));
}

function hasExit(view: AiView, dock: Dock, isBlocked: IsBlocked): boolean {
  const queue = ringOf(view, dock).filter((index) => !isBlocked(index));
  const seen = new Set(queue);
  for (const index of queue) {
    if (view.world.grid.slabs[index] === 0) return true;
    for (const next of neighbours(view, index)) {
      if (seen.has(next) || isBlocked(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

function isRefinery(view: AiView, defId: string): boolean {
  return view.defs.structure(defId)?.def.function === "refinery";
}

function builtDocks(view: AiView, player: number): Dock[] {
  const { store } = view.world;
  return [...store.alive()]
    .filter((id) => store.kind[id] === EntityKind.structure && store.owner[id] === player)
    .filter((id) => view.defs.structureAt(store.def[id])?.function === "refinery")
    .map((id) => ({
      origin: { x: toInt(store.x[id]), y: toInt(store.y[id]) },
      size: entityFootprint(view.defs, store, id),
    }));
}

/**
 * Keeps the seat's refineries usable: a new structure may not leave the dock ring of a refinery
 * without a free way out onto open ground. A ring that is already shut in is left alone.
 */
export class Clearance {
  private readonly blocked: Set<number>;
  private readonly docks: Dock[];
  private readonly open: Set<number>;

  constructor(
    private readonly view: AiView,
    player: number,
  ) {
    this.open = placementArea(view, player);
    this.blocked = new Set(structureTiles(view, () => true));
    this.docks = builtDocks(view, player).filter((dock) =>
      hasExit(view, dock, (index) => this.blocked.has(index)),
    );
  }

  spaceFor(defId: string, footprint: Footprint): PlacementSpace {
    const asDock = (site: Point): Dock[] =>
      isRefinery(this.view, defId) ? [{ origin: site, size: footprint }] : [];
    return {
      open: this.open,
      accepts: (site) => {
        const covered = new Set(tilesAt(this.view, site, footprint));
        const isBlocked: IsBlocked = (index) => this.blocked.has(index) || covered.has(index);
        return [...this.docks, ...asDock(site)].every((dock) =>
          hasExit(this.view, dock, isBlocked),
        );
      },
    };
  }

  claim(defId: string, site: Point, footprint: Footprint): void {
    for (const index of tilesAt(this.view, site, footprint)) {
      this.open.delete(index);
      this.blocked.add(index);
    }
    if (isRefinery(this.view, defId)) this.docks.push({ origin: site, size: footprint });
  }
}
