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

interface Hover {
  readonly x: number;
  readonly y: number;
  readonly cells: readonly GhostCell[];
}

type CommandBuilder = (cell: { x: number; y: number }) => PlacementCommand;

const SLAB_FOOTPRINT: GhostFootprint = { w: 1, h: 1 };
const IDLE: PlacementState = { kind: "idle" };

export class PlacementMode {
  private current: PlacementState = IDLE;
  private footprint: GhostFootprint = SLAB_FOOTPRINT;
  private hovered: Hover | undefined;
  private builder: CommandBuilder | undefined;

  constructor(private readonly player: number) {}

  get state(): PlacementState {
    return this.current;
  }

  get ghost(): readonly GhostCell[] {
    return this.hovered?.cells ?? [];
  }

  enterStructure(structureId: string, footprint: GhostFootprint): void {
    const player = this.player;
    this.begin({ kind: "placingStructure", structureId }, footprint, ({ x, y }) => ({
      type: "placeStructure",
      player,
      structureId,
      x,
      y,
    }));
  }

  enterSlab(): void {
    const player = this.player;
    this.begin({ kind: "placingSlab" }, SLAB_FOOTPRINT, ({ x, y }) => ({
      type: "placeSlab",
      player,
      x,
      y,
    }));
  }

  hover(x: number, y: number, area: PlacementArea): void {
    if (this.current.kind === "idle") return;
    this.hovered = { x, y, cells: ghostCells(area, this.footprint, x, y) };
  }

  confirm(): PlacementCommand | undefined {
    const hovered = this.hovered;
    const command = hovered && ghostIsValid(hovered.cells) ? this.builder?.(hovered) : undefined;
    if (command?.type === "placeStructure") this.cancel();
    return command;
  }

  cancel(): void {
    this.current = IDLE;
    this.builder = undefined;
    this.hovered = undefined;
  }

  private begin(state: PlacementState, footprint: GhostFootprint, builder: CommandBuilder): void {
    this.current = state;
    this.builder = builder;
    this.footprint = footprint;
    this.hovered = undefined;
  }
}
