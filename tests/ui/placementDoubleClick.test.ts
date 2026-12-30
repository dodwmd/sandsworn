import { describe, expect, it, vi } from "vitest";
import { routePlacement } from "../../src/ui/placementInput";

const point = { sx: 1, sy: 2 };
const modifiers = { shift: false, ctrl: false };

function routed(active: boolean): ReturnType<typeof vi.fn> {
  const doubleClick = vi.fn();
  const handlers = routePlacement(
    { preview: vi.fn(), select: vi.fn(), order: vi.fn(), doubleClick },
    { active: () => active, hover: vi.fn(), confirm: vi.fn(), cancel: vi.fn() },
  );
  handlers.doubleClick?.(point, modifiers);
  return doubleClick;
}

describe("double click while placing a structure", () => {
  it("is passed on when no ghost is showing", () => {
    expect(routed(false)).toHaveBeenCalledWith(point, modifiers);
  });

  it("is swallowed while a ghost is showing", () => {
    expect(routed(true)).not.toHaveBeenCalled();
  });
});
