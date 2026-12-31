import { ghostIsValid, ghostOf } from "../render/ghost";
import { SlabStroke } from "../game/slabStroke";
import type { Cell } from "../render/picking";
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
  readonly reason: string | undefined;
}

const SLAB_FOOTPRINT: GhostFootprint = { w: 1, h: 1 };
const IDLE: PlacementState = { kind: "idle" };

const normaliseZero = (n: number): number => n + 0;

export class PlacementMode {
  private current: PlacementState = IDLE;
  private footprint: GhostFootprint = SLAB_FOOTPRINT;
  private hovered: Hover | undefined;
  private placed: string | undefined;
  private paint: SlabStroke | undefined;
  private readonly startListeners = new Set<() => void>();

  constructor(private readonly player: number) {}

  get state(): PlacementState {
    return this.current;
  }

  get ghost(): readonly GhostCell[] {
    return this.hovered?.cells ?? [];
  }

  get reason(): string | undefined {
    return this.hovered?.reason;
  }

  get stroke(): SlabStroke | undefined {
    return this.paint;
  }

  beginStroke(pressed?: Cell): void {
    this.paint = this.current.kind === "placingSlab" ? new SlabStroke(pressed) : undefined;
  }

  endStroke(): void {
    this.paint = undefined;
  }

  get lastPlaced(): string | undefined {
    return this.placed;
  }

  leave(): void {
    this.hovered = undefined;
  }

  onStart(listener: () => void): () => void {
    this.startListeners.add(listener);
    return () => {
      this.startListeners.delete(listener);
    };
  }

  enterStructure(structureId: string, footprint: GhostFootprint): void {
    this.begin({ kind: "placingStructure", structureId }, footprint);
  }

  enterSlab(): void {
    this.begin({ kind: "placingSlab" }, SLAB_FOOTPRINT);
  }

  hover(x: number, y: number, area: PlacementArea): void {
    if (this.current.kind === "idle") return;
    this.revalidate(x, y, area);
  }

  confirm(area: PlacementArea): PlacementCommand | undefined {
    const previous = this.hovered;
    if (previous) this.revalidate(previous.x, previous.y, area);
    return this.commitIfPlaceable();
  }

  cancel(): void {
    this.current = IDLE;
    this.hovered = undefined;
    this.placed = undefined;
    this.paint = undefined;
  }

  private commitIfPlaceable(): PlacementCommand | undefined {
    const { current, hovered } = this;
    const placeable = hovered && current.kind !== "idle" && ghostIsValid(this.ghost);
    return placeable ? this.commit(current, hovered) : undefined;
  }

  private commit(state: ActiveState, hover: Hover): PlacementCommand {
    const command = this.buildCommand(state, hover);
    if (state.kind === "placingStructure") {
      this.cancel();
      this.placed = state.structureId;
    }
    return command;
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

  private revalidate(x: number, y: number, area: PlacementArea): void {
    this.hovered = undefined;
    const started = this.current;
    const { cells, reason } = ghostOf(area, this.footprint, x, y);
    if (this.current !== started) return;
    this.hovered = { x: normaliseZero(x), y: normaliseZero(y), cells, reason };
  }

  private begin(state: PlacementState, footprint: GhostFootprint): void {
    this.placed = undefined;
    this.paint = undefined;
    this.current = state;
    this.footprint = footprint;
    this.hovered = undefined;
    for (const listener of this.startListeners) listener();
  }
}
