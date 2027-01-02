import { describe, expect, it, vi } from "vitest";
import { SelectionStore } from "../../src/ui/selectionStore";
import type { UnitChanges } from "../../src/ui/unitChangeSet";

const changes = (part: Partial<UnitChanges>): UnitChanges => ({
  present: [],
  structures: [],
  died: [],
  ...part,
});

describe("the two kinds of selection", () => {
  it("holds units or one structure, never both", () => {
    const store = new SelectionStore();
    store.set([1, 2]);
    expect(store.units).toEqual([1, 2]);
    expect(store.structure).toBeUndefined();
    store.setStructure(40);
    expect(store.units).toEqual([]);
    expect(store.structure).toBe(40);
    store.set([40]);
    expect(store.units).toEqual([40]);
    expect(store.structure).toBeUndefined();
  });

  it("tells subscribers when the same id changes kind", () => {
    const store = new SelectionStore();
    const listener = vi.fn();
    store.set([40]);
    store.subscribe(listener);
    store.setStructure(40);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("keeps units only as own units and a structure only as an own structure", () => {
    const store = new SelectionStore();
    store.set([40]);
    store.observe(changes({ structures: [40] }));
    expect(store.units).toEqual([]);
    store.setStructure(40);
    store.observe(changes({ present: [40] }));
    expect(store.structure).toBeUndefined();
  });

  it("keeps a structure that is still there and drops one that was sold or destroyed", () => {
    const store = new SelectionStore();
    store.setStructure(40);
    store.observe(changes({ structures: [40] }));
    expect(store.structure).toBe(40);
    store.observe(changes({ structures: [40], died: [40] }));
    expect(store.structure).toBeUndefined();
  });

  it("does not notify when an observation changes nothing", () => {
    const store = new SelectionStore();
    store.set([1, 2]);
    const listener = vi.fn();
    store.subscribe(listener);
    store.observe(changes({ present: [1, 2] }));
    expect(listener).not.toHaveBeenCalled();
  });
});
