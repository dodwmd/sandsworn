import { describe, expect, it, vi } from "vitest";
import { SelectionStore } from "../../src/ui/selectionStore";

describe("a structure selection", () => {
  it("exists only after setStructure and ends with any other set", () => {
    const store = new SelectionStore();
    expect(store.isStructure).toBe(false);
    store.setStructure(40);
    expect(store.current).toEqual([40]);
    expect(store.isStructure).toBe(true);
    store.set([40]);
    expect(store.isStructure).toBe(false);
  });

  it("tells subscribers when the same id changes from units to a structure", () => {
    const store = new SelectionStore();
    const listener = vi.fn();
    store.set([40]);
    store.subscribe(listener);
    store.setStructure(40);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("retain keeps the structure flag while the id stays, and clears it when it goes", () => {
    const store = new SelectionStore();
    store.setStructure(40);
    store.retain((ids) => ids);
    expect(store.isStructure).toBe(true);
    store.retain(() => []);
    expect(store.current).toEqual([]);
    expect(store.isStructure).toBe(false);
  });

  it("retain does not notify when nothing changed", () => {
    const store = new SelectionStore();
    store.set([1, 2]);
    const listener = vi.fn();
    store.subscribe(listener);
    store.retain((ids) => ids);
    expect(listener).not.toHaveBeenCalled();
  });
});
