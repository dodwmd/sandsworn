import type { PlacementArea } from "../render/ghost";
import type { Cell } from "../render/picking";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { PixelPoint } from "../ui/canvasPointer";
import type { PlacementMode } from "../ui/placement";
import type { PlacementPorts } from "../ui/placementInput";
import { cellsAlong } from "./cellLine";
import type { LevelTerrain } from "./levelTerrain";
import { placementAreaOf, type OccupancyView } from "./placementArea";
import {
  createPlacementPresenter,
  type GhostSink,
  type LabelSink,
  type PlacementPresenter,
} from "./placementPresenter";
import { placementReasonText } from "./placementReason";
import type { GameCommand } from "./protocol";
import { createSlabPaint, type SlabPaint } from "./slabPaint";

export interface PlacementControlDeps {
  readonly mode: PlacementMode;
  readonly level: LevelTerrain;
  readonly slabCost: number;
  readonly ghost: GhostSink;
  readonly label: LabelSink;
  view(): OccupancyView | undefined;
  cellAt(point: PixelPoint): Cell | null;
  submit(commands: readonly GameCommand[]): void;
}

export interface PlacementControl extends PlacementPorts {
  step(): void;
}

class PlacementController implements PlacementControl {
  private readonly paint: SlabPaint;
  private readonly presenter: PlacementPresenter;
  private pointer: PixelPoint | undefined;
  private lastKey = "";
  private strokeAt: Cell | undefined;
  private pressCell: Cell | undefined;

  constructor(private readonly deps: PlacementControlDeps) {
    this.paint = createSlabPaint(deps.level, deps.slabCost);
    this.presenter = createPlacementPresenter({
      mode: deps.mode,
      ghost: deps.ghost,
      label: deps.label,
      describe: () => this.describe(),
    });
  }

  active = (): boolean => this.deps.mode.state.kind !== "idle";

  hover(point: PixelPoint): void {
    this.pointer = point;
    this.refresh();
  }

  press(point: PixelPoint): void {
    const { mode } = this.deps;
    if (mode.state.kind !== "placingSlab") return;
    mode.beginStroke();
    this.pressCell = this.deps.cellAt(point) ?? undefined;
  }

  drag(point: PixelPoint): void {
    this.pointer = point;
    const cell = this.deps.mode.stroking ? this.deps.cellAt(point) : null;
    if (cell) this.paintTo(cell);
  }

  confirm(point: PixelPoint): void {
    const cell = this.deps.cellAt(point);
    if (cell && this.deps.mode.stroking) this.paintTo(cell);
    else if (cell) this.confirmCell(cell);
    this.resetStroke();
  }

  cancel(): void {
    this.deps.mode.cancel();
    this.resetStroke();
  }

  abort(): void {
    this.resetStroke();
  }

  step(): void {
    if (!this.deps.mode.stroking) this.resetStroke();
    if (this.active()) this.refresh();
    this.presenter.present(this.pointer);
  }

  private resetStroke(): void {
    this.deps.mode.endStroke();
    this.strokeAt = undefined;
    this.pressCell = undefined;
    this.paint.endStroke();
  }

  private areaNow(): PlacementArea | undefined {
    const { state } = this.deps.mode;
    const view = this.deps.view();
    if (state.kind === "idle" || !view) return undefined;
    if (state.kind === "placingSlab") return this.paint.areaFor(view.snapshot);
    return placementAreaOf(this.deps.level, view, LOCAL_PLAYER, state.structureId);
  }

  private aim(cell: Cell | null, area: PlacementArea): void {
    if (cell) this.deps.mode.hover(cell.x, cell.y, area);
    else this.deps.mode.leave();
  }

  private refresh(): void {
    const cell = this.pointer && this.deps.cellAt(this.pointer);
    const tick = this.deps.view()?.snapshot.tick;
    const where = cell ? `${String(cell.x)},${String(cell.y)}` : "off";
    const key = `${where}@${String(tick)}`;
    if (!this.pointer || key === this.lastKey) return;
    this.lastKey = key;
    const area = this.areaNow();
    if (area) this.aim(cell ?? null, area);
  }

  private describe(): string | undefined {
    const { mode } = this.deps;
    if (mode.ghost.length === 0) return undefined;
    if (mode.state.kind === "placingSlab") return this.paint.describe(mode.reason);
    return mode.reason === undefined ? undefined : placementReasonText(mode.reason);
  }

  private confirmCell(cell: Cell): void {
    const area = this.areaNow();
    if (!area) return;
    this.aim(cell, area);
    if (this.deps.mode.state.kind === "placingSlab" && this.paint.isLaid(cell.x, cell.y)) return;
    const command = this.deps.mode.confirm(area);
    if (!command) return;
    if (command.type === "placeSlab") {
      this.paint.lay(command.x, command.y, this.deps.view()?.snapshot.tick ?? 0);
    }
    this.deps.submit([command]);
  }

  private paintTo(cell: Cell): void {
    const from = this.strokeAt ?? this.pressCell ?? cell;
    const path = this.strokeAt ? [] : [from];
    this.strokeAt = cell;
    for (const step of [...path, ...cellsAlong(from, cell)]) this.confirmCell(step);
  }
}

export function createPlacementControl(deps: PlacementControlDeps): PlacementControl {
  return new PlacementController(deps);
}
