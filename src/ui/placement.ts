import { ghostCells, ghostIsValid } from "../render/ghost";
import type { GhostCell, GhostFootprint, PlacementArea } from "../render/ghost";

export type PlacementCommand =
  | {
      readonly type: "placeStructure";
      readonly player: number;
      readonly structureId: string;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly type: "placeSlab";
      readonly player: number;
      readonly x: number;
      readonly y: number;
    };

export type PlacementState =
  | { readonly kind: "idle" }
  | { readonly kind: "placingSlab" }
  | { readonly kind: "placingStructure"; readonly structureId: string };

type ActiveState = Exclude<PlacementState, { readonly kind: "idle" }>;

interface Hover {
  readonly x: number;
  readonly y: number;
  readonly cells: readonly GhostCell[];
}

const SLAB_FOOTPRINT: GhostFootprint = { w: 1, h: 1 };
const IDLE: PlacementState = { kind: "idle" };

export class PlacementMode {
  private current: PlacementState = IDLE;
  private footprint: GhostFootprint = SLAB_FOOTPRINT;
  private hovered: Hover | undefined;

  constructor(private readonly player: number) {}

  get state(): PlacementState {
    return this.current;
  }

  get ghost(): readonly GhostCell[] {
    return this.hovered?.cells ?? [];
  }

  enterStructure(structureId: string, footprint: GhostFootprint): void {
    this.begin({ kind: "placingStructure", structureId }, footprint);
  }

  enterSlab(): void {
    this.begin({ kind: "placingSlab" }, SLAB_FOOTPRINT);
  }

  hover(x: number, y: number, area: PlacementArea): void {
    if (this.current.kind === "idle") return;
    this.hovered = undefined;
    this.hovered = { x, y, cells: ghostCells(area, this.footprint, x, y) };
  }

  confirm(area: PlacementArea): PlacementCommand | undefined {
    const { hovered, current } = this;
    const cells = hovered ? ghostCells(area, this.footprint, hovered.x, hovered.y) : [];
    if (hovered) this.hovered = { ...hovered, cells };
    const command =
      hovered && current.kind !== "idle" && ghostIsValid(cells)
        ? this.buildCommand(current, hovered)
        : undefined;
    if (command && current.kind === "placingStructure") this.cancel();
    return command;
  }

  cancel(): void {
    this.current = IDLE;
    this.hovered = undefined;
  }

  private buildCommand(state: ActiveState, hover: Hover): PlacementCommand {
    return state.kind === "placingStructure"
      ? this.structureCommand(state.structureId, hover)
      : this.slabCommand(hover);
  }

  private structureCommand(structureId: string, { x, y }: Hover): PlacementCommand {
    return { type: "placeStructure", player: this.player, structureId, x, y };
  }

  private slabCommand({ x, y }: Hover): PlacementCommand {
    return { type: "placeSlab", player: this.player, x, y };
  }

  private begin(state: PlacementState, footprint: GhostFootprint): void {
    this.current = state;
    this.footprint = footprint;
    this.hovered = undefined;
  }
}
