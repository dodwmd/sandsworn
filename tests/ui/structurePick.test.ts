// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { ScreenPoint } from "../../src/render/picking";
import type { PointerHandlers } from "../../src/ui/canvasPointer";
import { SelectionStore } from "../../src/ui/selectionStore";
import { withStructureSelection } from "../../src/ui/structurePick";

const PLAYER = 0;
const UNIT: ScreenPoint = { id: 3, sx: 100, sy: 100, owner: PLAYER };
const STRUCTURE_ID = 40;
const NONE = { shift: false, ctrl: false };
const click = (at: number): { x0: number; y0: number; x1: number; y1: number } => ({
  x0: at,
  y0: at,
  x1: at,
  y1: at,
});

function setup(units: readonly ScreenPoint[] = [UNIT]): {
  handlers: PointerHandlers;
  base: ReturnType<typeof vi.fn>;
  store: SelectionStore;
} {
  const base = vi.fn();
  const store = new SelectionStore();
  const inner: PointerHandlers = { preview: vi.fn(), select: base, order: vi.fn() };
  const handlers = withStructureSelection(inner, store, {
    player: PLAYER,
    unitPoints: () => units,
    ownStructureAt: ({ sx }) => (sx >= 200 ? STRUCTURE_ID : undefined),
  });
  return { handlers, base, store };
}

describe("selecting an own structure by clicking it", () => {
  it("selects the structure without involving the unit rules", () => {
    const { handlers, base, store } = setup();
    handlers.select(click(220), NONE);
    expect(store.current).toEqual([STRUCTURE_ID]);
    expect(store.isStructure).toBe(true);
    expect(base).not.toHaveBeenCalled();
  });

  it("prefers a unit standing near the click", () => {
    const { handlers, base, store } = setup([{ ...UNIT, sx: 205, sy: 220 }]);
    handlers.select({ x0: 205, y0: 220, x1: 205, y1: 220 }, NONE);
    expect(store.current).toEqual([]);
    expect(base).toHaveBeenCalledOnce();
  });

  it("does not select a structure with a drag box", () => {
    const { handlers, base, store } = setup();
    handlers.select({ x0: 200, y0: 200, x1: 260, y1: 260 }, NONE);
    expect(store.current).toEqual([]);
    expect(base).toHaveBeenCalledOnce();
  });

  it("leaves modified clicks to the unit rules", () => {
    const { handlers, base, store } = setup();
    handlers.select(click(220), { shift: true, ctrl: false });
    handlers.select(click(220), { shift: false, ctrl: true });
    expect(store.current).toEqual([]);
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
      { player: PLAYER, unitPoints: () => [], ownStructureAt: () => undefined },
    );
    handlers.preview(null);
    handlers.order({ sx: 1, sy: 2 });
    expect(preview).toHaveBeenCalledWith(null);
    expect(order).toHaveBeenCalledWith({ sx: 1, sy: 2 });
  });
});
