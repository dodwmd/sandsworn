import type { Point } from "../ai/types";
import { dockBoardOf } from "./dockBoard";
import { EntityKind } from "./defs";
import { DockRing, tilesAt, type KeptOpen } from "./dockRing";
import { toInt } from "./fixed";
import { joinedSlab, placementArea } from "./enemyAiArea";
import type { PlacementSpace } from "./enemyAiSites";
import type { AiView } from "./enemyAiView";
import type { Footprint } from "./footprints";
import { trainsUnits } from "./trainsUnits";

function keptOpenBy(view: AiView, player: number): KeptOpen {
  const { store } = view.world;
  const unitTiles = [...store.alive()]
    .filter((id) => store.kind[id] === EntityKind.unit && store.owner[id] === player)
    .map((id) => ({ x: toInt(store.x[id]), y: toInt(store.y[id]) }));
  return {
    keepsExitOpen: (defId) => {
      const structure = view.defs.structure(defId);
      return structure !== undefined && trainsUnits(structure.def);
    },
    unitTiles,
  };
}

/** A seat's free building ground, narrowed so its refineries keep a way out. */
export class Clearance {
  readonly joined: ReadonlySet<number>;
  private readonly open: Set<number>;
  private readonly rings: DockRing;

  constructor(
    private readonly view: AiView,
    player: number,
  ) {
    this.joined = joinedSlab(view, player);
    this.open = placementArea(view, this.joined);
    this.rings = new DockRing(dockBoardOf(view), player, keptOpenBy(view, player));
  }

  spaceFor(defId: string, footprint: Footprint): PlacementSpace {
    return {
      open: this.open,
      accepts: (site) => this.rings.keepsDocksOpen(defId, site, footprint),
    };
  }

  claim(defId: string, site: Point, footprint: Footprint): void {
    for (const index of tilesAt(this.view.world.grid, site, footprint)) this.open.delete(index);
    this.rings.claim(defId, site, footprint);
  }
}
