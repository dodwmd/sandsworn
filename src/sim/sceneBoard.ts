import { dockBoardOf } from "./dockBoard";
import { occupiedTiles } from "./occupancy";
import type { PlacementBoard } from "./placementJudge";
import type { Scene } from "./structureGrid";

export function placementBoardOf(scene: Scene): PlacementBoard {
  return { ...dockBoardOf(scene), occupied: occupiedTiles(scene.world, scene.defs) };
}
