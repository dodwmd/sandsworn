import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { GhostCell, PlacementArea } from "../render/ghost";
import type { Cell } from "../render/picking";
import type { PixelPoint } from "../ui/canvasPointer";
import type { PlacementMode } from "../ui/placement";
import type { PlacementPorts } from "../ui/placementInput";
import type { LevelTerrain } from "./levelTerrain";
import { placementReasonText } from "./placementReason";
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
  readonly label: LabelSink;
  view(): OccupancyView | undefined;
  cellAt(point: PixelPoint): Cell | null;
  submit(commands: readonly GameCommand[]): void;
}

export interface PlacementControl extends PlacementPorts {
  step(): void;
}

interface LabelSink {
  show(text: string, point: PixelPoint): void;
  hide(): void;
}

interface Watch {
  pointer: PixelPoint | undefined;
  key: string;
  shown: readonly GhostCell[] | undefined;
  labelled: string | undefined;
}

export function createPlacementControl(deps: PlacementControlDeps): PlacementControl {
  const { mode, level, ghost, label } = deps;
  const watch: Watch = { pointer: undefined, key: "", shown: undefined, labelled: undefined };
  const areaNow = (): PlacementArea | undefined => {
    const { state } = mode;
    if (state.kind === "placingSlab") return slabAreaOf(level);
    const view = deps.view();
    if (state.kind === "idle" || !view) return undefined;
    return placementAreaOf(level, view, LOCAL_PLAYER, state.structureId);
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
  const explain = (): void => {
    const { pointer } = watch;
    const { reason } = mode;
    const text = reason === undefined || !pointer ? "" : placementReasonText(reason);
    const key = pointer ? `${text}@${String(pointer.sx)},${String(pointer.sy)}` : text;
    if (key === watch.labelled) return;
    watch.labelled = key;
    if (text && pointer) label.show(text, pointer);
    else label.hide();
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
      explain();
    },
  };
}
