import type { GhostCell, PlacementArea } from "../render/ghost";
import type { Cell } from "../render/picking";
import type { PixelPoint } from "../ui/canvasPointer";
import type { PlacementMode } from "../ui/placement";
import type { PlacementPorts } from "../ui/placementInput";
import type { LevelTerrain } from "./levelTerrain";
import { placementAreaOf, slabAreaOf, type OccupancyView } from "./placementArea";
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

interface Watch {
  pointer: PixelPoint | undefined;
  key: string;
  shown: readonly GhostCell[] | undefined;
}

export function createPlacementControl(deps: PlacementControlDeps): PlacementControl {
  const { mode, level, ghost } = deps;
  const watch: Watch = { pointer: undefined, key: "", shown: undefined };
  const areaNow = (): PlacementArea | undefined => {
    if (mode.state.kind === "placingSlab") return slabAreaOf(level);
    const view = deps.view();
    return view && placementAreaOf(level, view);
  };
  const aim = (point: PixelPoint, area: PlacementArea): Cell | null => {
    const cell = deps.cellAt(point);
    if (cell) mode.hover(cell.x, cell.y, area);
    else mode.leave();
    return cell;
  };
  const refresh = (): void => {
    const { pointer } = watch;
    const cell = pointer && deps.cellAt(pointer);
    const tick = deps.view()?.snapshot.tick;
    const where = cell ? `${String(cell.x)},${String(cell.y)}` : "off";
    const key = `${where}@${String(tick)}`;
    if (!pointer || key === watch.key) return;
    watch.key = key;
    const area = areaNow();
    if (area) aim(pointer, area);
  };
  const present = (): void => {
    const cells = mode.ghost.length > 0 ? mode.ghost : undefined;
    if (cells === watch.shown) return;
    watch.shown = cells;
    if (cells) ghost.show(cells);
    else ghost.hide();
  };
  return {
    active: () => mode.state.kind !== "idle",
    hover(point) {
      watch.pointer = point;
      refresh();
    },
    confirm(point) {
      const area = areaNow();
      if (!area || !aim(point, area)) return;
      const command = mode.confirm(area);
      if (command) deps.submit([command]);
    },
    cancel() {
      mode.cancel();
    },
    step() {
      if (mode.state.kind !== "idle") refresh();
      present();
    },
  };
}
