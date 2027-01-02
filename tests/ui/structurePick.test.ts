// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { PointerHandlers } from "../../src/ui/canvasPointer";
import { SelectionStore } from "../../src/ui/selectionStore";
import { withStructureSelection, type PickedEntity } from "../../src/ui/structurePick";

const PLAYER = 0;
const STRUCTURE_ID = 40;
const NONE = { shift: false, ctrl: false };
const click = (at: number): { x0: number; y0: number; x1: number; y1: number } => ({
  x0: at,
  y0: at,
  x1: at,
  y1: at,
});

const ownStructure: PickedEntity = { id: STRUCTURE_ID, owner: PLAYER, structure: true };

function setup(picked: PickedEntity | undefined = ownStructure): {
  handlers: PointerHandlers;
  base: ReturnType<typeof vi.fn>;
  store: SelectionStore;
} {
  const base = vi.fn();
  const store = new SelectionStore();
  const inner: PointerHandlers = { preview: vi.fn(), select: base, order: vi.fn() };
  const handlers = withStructureSelection(inner, store, {
    player: PLAYER,
    entityAt: ({ sx }) => (sx >= 200 ? picked : undefined),
  });
  return { handlers, base, store };
}

describe("selecting an own structure by clicking it", () => {
  it("selects the structure without involving the unit rules", () => {
    const { handlers, base, store } = setup();
    handlers.select(click(220), NONE);
    expect(store.units).toEqual([]);
    expect(store.structure).toBe(STRUCTURE_ID);
    expect(base).not.toHaveBeenCalled();
  });

  it("asks the picker at the centre of a click that moved a little", () => {
    const entityAt = vi.fn(() => ownStructure);
    const inner: PointerHandlers = { preview: vi.fn(), select: vi.fn(), order: vi.fn() };
    const handlers = withStructureSelection(inner, new SelectionStore(), {
      player: PLAYER,
      entityAt,
    });
    handlers.select({ x0: 203, y0: 211, x1: 205, y1: 213 }, NONE);
    expect(entityAt).toHaveBeenCalledWith({ sx: 204, sy: 212 });
  });

  it("leaves a click that names a unit to the unit rules", () => {
    const { handlers, base, store } = setup({ id: 3, owner: PLAYER, structure: false });
    handlers.select(click(220), NONE);
    expect(store.structure).toBeUndefined();
    expect(base).toHaveBeenCalledOnce();
  });

  it("does not select an enemy structure", () => {
    const { handlers, base, store } = setup({ ...ownStructure, owner: 1 });
    handlers.select(click(220), NONE);
    expect(store.structure).toBeUndefined();
    expect(base).toHaveBeenCalledOnce();
  });

  it("does not select a structure with a drag box", () => {
    const { handlers, base, store } = setup();
    handlers.select({ x0: 200, y0: 200, x1: 260, y1: 260 }, NONE);
    expect(store.units).toEqual([]);
    expect(base).toHaveBeenCalledOnce();
  });

  it("leaves modified clicks to the unit rules", () => {
    const { handlers, base, store } = setup();
    handlers.select(click(220), { shift: true, ctrl: false });
    handlers.select(click(220), { shift: false, ctrl: true });
    expect(store.units).toEqual([]);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("passes a click on bare ground on, so it still deselects", () => {
    const { handlers, base } = setup();
    handlers.select(click(150), NONE);
    expect(base).toHaveBeenCalledOnce();
  });

  it("forwards preview and order untouched", () => {
    const preview = vi.fn();
    const order = vi.fn();
    const handlers = withStructureSelection(
      { preview, select: vi.fn(), order },
      new SelectionStore(),
      { player: PLAYER, entityAt: () => undefined },
    );
    handlers.preview(null);
    handlers.order({ sx: 1, sy: 2 }, { shift: false, ctrl: false });
    expect(preview).toHaveBeenCalledWith(null);
    expect(order).toHaveBeenCalledWith({ sx: 1, sy: 2 }, { shift: false, ctrl: false });
  });
});
