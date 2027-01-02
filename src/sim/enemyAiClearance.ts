import type { Point } from "../ai/types";
import { dockBoardOf } from "./dockBoard";
import { DockRing, tilesAt } from "./dockRing";
import { joinedSlab, placementArea } from "./enemyAiArea";
import type { PlacementSpace } from "./enemyAiSites";
import type { AiView } from "./enemyAiView";
import type { Footprint } from "./footprints";
import { trainsUnits } from "./trainsUnits";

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
    this.rings = new DockRing(dockBoardOf(view), player, (defId) => {
      const structure = view.defs.structure(defId);
      return structure !== undefined && trainsUnits(structure.def);
    });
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
