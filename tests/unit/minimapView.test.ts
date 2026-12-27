// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createMinimapView } from "../../src/ui/minimapView";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";

function fakeContext(): { ctx: CanvasRenderingContext2D; painted: Uint8ClampedArray[] } {
  const painted: Uint8ClampedArray[] = [];
  const ctx = {
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: (image: { data: Uint8ClampedArray }) => {
      painted.push(Uint8ClampedArray.from(image.data));
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, painted };
}

function setup(): { painted: Uint8ClampedArray[]; update: (fog: number[]) => void } {
  const canvas = document.createElement("canvas");
  const { ctx, painted } = fakeContext();
  vi.spyOn(canvas, "getContext").mockReturnValue(ctx);
  const view = createMinimapView(canvas, { width: 2, height: 1 }, new Uint8Array(2));
  return {
    painted,
    update: (fog) => {
      view.update({ fog: Uint8Array.from(fog), entities: [], viewerOwner: 0, ownerColors: [] });
    },
  };
}

describe("minimap view", () => {
  it("sizes the canvas to the map", () => {
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue(fakeContext().ctx);
    createMinimapView(canvas, { width: 5, height: 3 }, new Uint8Array(15));
    expect([canvas.width, canvas.height]).toEqual([5, 3]);
  });

  it("paints hidden cells black and visible cells in terrain colour", () => {
    const { painted, update } = setup();
    update([HIDDEN, VISIBLE]);
    const image = painted.at(-1);
    expect(Array.from(image?.subarray(0, 4) ?? [])).toEqual([0, 0, 0, 255]);
    expect(Array.from(image?.subarray(4, 8) ?? [])).not.toEqual([0, 0, 0, 255]);
  });

  it("repaints when the fog changes", () => {
    const { painted, update } = setup();
    update([HIDDEN, HIDDEN]);
    update([EXPLORED, HIDDEN]);
    expect(painted).toHaveLength(2);
    expect(painted[1]?.[0]).not.toBe(painted[0]?.[0]);
  });

  it("fails loudly without a 2d context", () => {
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue(null);
    expect(() => createMinimapView(canvas, { width: 1, height: 1 }, new Uint8Array(1))).toThrow(
      /2d/,
    );
  });
});
