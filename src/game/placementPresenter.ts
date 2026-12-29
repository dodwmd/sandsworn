import type { GhostCell } from "../render/ghost";
import type { PixelPoint } from "../ui/canvasPointer";
import type { PlacementMode } from "../ui/placement";

export interface GhostSink {
  show(cells: readonly GhostCell[]): void;
  hide(): void;
}

export interface LabelSink {
  show(text: string, point: PixelPoint): void;
  hide(): void;
}

export interface PlacementPresenterDeps {
  readonly mode: PlacementMode;
  readonly ghost: GhostSink;
  readonly label: LabelSink;
  describe(): string | undefined;
}

export interface PlacementPresenter {
  present(pointer: PixelPoint | undefined): void;
}

export function createPlacementPresenter(deps: PlacementPresenterDeps): PlacementPresenter {
  const { mode, ghost, label } = deps;
  let shown: readonly GhostCell[] | undefined;
  let labelled: string | undefined;
  const drawGhost = (): void => {
    const cells = mode.ghost.length > 0 ? mode.ghost : undefined;
    if (cells === shown) return;
    shown = cells;
    if (cells) ghost.show(cells);
    else ghost.hide();
  };
  const drawLabel = (pointer: PixelPoint | undefined): void => {
    const text = deps.describe();
    const key = text && pointer ? `${text}@${String(pointer.sx)},${String(pointer.sy)}` : "";
    if (key === labelled) return;
    labelled = key;
    if (text && pointer) label.show(text, pointer);
    else label.hide();
  };
  return {
    present(pointer) {
      drawGhost();
      drawLabel(pointer);
    },
  };
}
