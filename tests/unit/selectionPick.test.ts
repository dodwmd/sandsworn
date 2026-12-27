import { describe, expect, it } from "vitest";
import { applyPick } from "../../src/ui/selection";

const PLAIN = { shift: false, ctrl: false };

describe("applyPick", () => {
  it("replaces the selection without modifiers", () => {
    expect(applyPick([9, 2], [5, 1], PLAIN)).toEqual([1, 5]);
  });

  it("clears the selection when nothing is picked", () => {
    expect(applyPick([9, 2], [], PLAIN)).toEqual([]);
  });

  it("adds with shift, sorted and without duplicates", () => {
    expect(applyPick([9, 2], [5, 2], { shift: true, ctrl: false })).toEqual([2, 5, 9]);
  });

  it("keeps the selection when shift picks nothing", () => {
    expect(applyPick([9, 2], [], { shift: true, ctrl: false })).toEqual([2, 9]);
  });

  it("toggles each picked unit with ctrl", () => {
    expect(applyPick([9, 2], [2, 7], { shift: false, ctrl: true })).toEqual([7, 9]);
  });

  it("keeps the selection when ctrl picks nothing", () => {
    expect(applyPick([9, 2], [], { shift: false, ctrl: true })).toEqual([2, 9]);
  });

  it("lets ctrl win over shift", () => {
    expect(applyPick([9, 2], [2], { shift: true, ctrl: true })).toEqual([9]);
  });
});
