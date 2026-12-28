import type { GhostCell, PlacementArea } from "../render/ghost";
import type { Cell } from "../render/picking";
import type { PixelPoint } from "../ui/canvasPointer";
import type { PlacementMode } from "../ui/placement";
import type { PlacementPorts } from "../ui/placementInput";
import type { LevelTerrain } from "./levelTerrain";
import { placementAreaOf, type OccupancyView } from "./placementArea";
import type { GameCommand } from "./protocol";

interface GhostSink {
  show(cells: readonly GhostCell[]): void;
  hide(): void;
}

export interface PlacementControlDeps {
  readonly mode: PlacementMode;
  readonly level: LevelTerrain;
  readonly ghost: GhostSink;
  view(): OccupancyView | undefined;
  cellAt(point: PixelPoint): Cell | null;
  submit(commands: readonly GameCommand[]): void;
}

export interface PlacementControl extends PlacementPorts {
  step(): void;
}

export function createPlacementControl(deps: PlacementControlDeps): PlacementControl {
  const { mode, level, ghost } = deps;
  const areaNow = (): PlacementArea | undefined => {
    const view = deps.view();
    return view && placementAreaOf(level, view);
  };
  return {
    active: () => mode.state.kind !== "idle",
    hover(point) {
      const cell = deps.cellAt(point);
      const area = cell && areaNow();
      if (cell && area) mode.hover(cell.x, cell.y, area);
    },
    confirm() {
      const area = areaNow();
      const command = area && mode.confirm(area);
      if (command) deps.submit([command]);
    },
    cancel() {
      mode.cancel();
    },
    step() {
      if (mode.ghost.length > 0) ghost.show(mode.ghost);
      else ghost.hide();
    },
  };
}
