import { describe, expect, it, vi } from "vitest";
import type { PointerHandlers } from "../../src/ui/canvasPointer";
import type { ClickTarget } from "../../src/ui/commands";
import { withRallyOrders } from "../../src/ui/rallyInput";
import { SelectionStore } from "../../src/ui/selectionStore";

const STRUCTURE_ID = 40;
const POINT = { sx: 10, sy: 20 };
const SHIFT = { shift: true, ctrl: false };

function setup(target: ClickTarget | null): {
  handlers: PointerHandlers;
  store: SelectionStore;
  order: ReturnType<typeof vi.fn>;
  setRally: ReturnType<typeof vi.fn>;
} {
  const order = vi.fn();
  const setRally = vi.fn();
  const store = new SelectionStore();
  const inner: PointerHandlers = { preview: vi.fn(), select: vi.fn(), order };
  const handlers = withRallyOrders(inner, store, { targetAt: () => target, setRally });
  return { handlers, store, order, setRally };
}

const ground: ClickTarget = { kind: "ground", x: 7, y: 9 };

describe("right click with a structure selected", () => {
  it("sets the rally cell on bare ground and issues no unit order", () => {
    const { handlers, store, order, setRally } = setup(ground);
    store.setStructure(STRUCTURE_ID);
    handlers.order(POINT, SHIFT);
    expect(setRally).toHaveBeenCalledExactlyOnceWith(STRUCTURE_ID, { x: 7, y: 9 });
    expect(order).not.toHaveBeenCalled();
  });

  it("sets just the rally cell on a glint tile", () => {
    const { handlers, store, setRally } = setup({ kind: "glint", x: 3, y: 4 });
    store.setStructure(STRUCTURE_ID);
    handlers.order(POINT, SHIFT);
    expect(setRally).toHaveBeenCalledExactlyOnceWith(STRUCTURE_ID, { x: 3, y: 4 });
  });

  it("ignores a click on another entity", () => {
    const entity: ClickTarget = {
      kind: "entity",
      x: 5,
      y: 5,
      id: 3,
      owner: 1,
      unitClass: "infantry",
      refinery: false,
    };
    const { handlers, store, order, setRally } = setup(entity);
    store.setStructure(STRUCTURE_ID);
    handlers.order(POINT, SHIFT);
    expect(setRally).not.toHaveBeenCalled();
    expect(order).not.toHaveBeenCalled();
  });

  it("ignores a click that hits no cell", () => {
    const { handlers, store, order, setRally } = setup(null);
    store.setStructure(STRUCTURE_ID);
    handlers.order(POINT, SHIFT);
    expect(setRally).not.toHaveBeenCalled();
    expect(order).not.toHaveBeenCalled();
  });
});

describe("right click without a structure selected", () => {
  it("leaves unit orders alone", () => {
    const { handlers, store, order, setRally } = setup(ground);
    store.set([1, 2]);
    handlers.order(POINT, SHIFT);
    expect(order).toHaveBeenCalledExactlyOnceWith(POINT, SHIFT);
    expect(setRally).not.toHaveBeenCalled();
  });

  it("forwards preview and select untouched", () => {
    const preview = vi.fn();
    const select = vi.fn();
    const handlers = withRallyOrders({ preview, select, order: vi.fn() }, new SelectionStore(), {
      targetAt: () => null,
      setRally: vi.fn(),
    });
    handlers.preview(null);
    handlers.select({ x0: 0, y0: 0, x1: 0, y1: 0 }, { shift: false, ctrl: false });
    expect(preview).toHaveBeenCalledOnce();
    expect(select).toHaveBeenCalledOnce();
  });
});
