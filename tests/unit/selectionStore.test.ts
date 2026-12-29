import { describe, expect, it, vi } from "vitest";
import { SelectionStore } from "../../src/ui/selectionStore";

describe("selection store", () => {
  it("starts empty and notifies subscribers when the ids change", () => {
    const store = new SelectionStore();
    const heard = vi.fn();
    store.subscribe(heard);
    expect(store.current).toEqual([]);
    store.set([2, 5]);
    expect(store.current).toEqual([2, 5]);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("stays silent when the same ids are set again", () => {
    const store = new SelectionStore();
    store.set([1, 2]);
    const heard = vi.fn();
    store.subscribe(heard);
    store.set([1, 2]);
    expect(heard).not.toHaveBeenCalled();
  });

  it("stops notifying after unsubscribe", () => {
    const store = new SelectionStore();
    const heard = vi.fn();
    store.subscribe(heard)();
    store.set([1]);
    expect(heard).not.toHaveBeenCalled();
  });
});
