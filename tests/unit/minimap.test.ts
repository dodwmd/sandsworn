import { describe, expect, it } from "vitest";
import {
  cameraViewportCorners,
  minimapToWorld,
  renderMinimap,
  worldToMinimap,
  type MinimapInput,
} from "../../src/ui/minimap";

const wideMap = { width: 8, height: 4 };
const wideMinimap = { width: 16, height: 8 };

describe("minimap transforms", () => {
  it("round-trips a world cell through a non-square minimap", () => {
    for (let y = 0; y < wideMap.height; y++) {
      for (let x = 0; x < wideMap.width; x++) {
        const px = worldToMinimap({ x, y }, wideMap, wideMinimap);
        expect(minimapToWorld(px, wideMap, wideMinimap)).toEqual({ x, y });
      }
    }
  });

  it("clamps out-of-range inputs to bounds", () => {
    expect(worldToMinimap({ x: -5, y: 99 }, wideMap, wideMinimap)).toEqual({ x: 0, y: 7 });
    expect(minimapToWorld({ x: 100, y: -3 }, wideMap, wideMinimap)).toEqual({ x: 7, y: 0 });
  });

  it("maps a click to the camera target cell", () => {
    expect(minimapToWorld({ x: 8, y: 4 }, wideMap, wideMinimap)).toEqual({ x: 4, y: 2 });
  });

  it("returns the four viewport corners in minimap pixels", () => {
    const corners = cameraViewportCorners(
      { x: 1, y: 1, width: 4, height: 2 },
      wideMap,
      wideMinimap,
    );
    expect(corners).toEqual([
      { x: 2, y: 2 },
      { x: 10, y: 2 },
      { x: 10, y: 6 },
      { x: 2, y: 6 },
    ]);
  });

  it("clamps viewport corners that extend past the map", () => {
    const corners = cameraViewportCorners(
      { x: 6, y: 3, width: 10, height: 10 },
      wideMap,
      wideMinimap,
    );
    expect(corners[2]).toEqual({ x: 15, y: 7 });
  });
});

const map = { width: 4, height: 4 };
const colors = [
  [0, 255, 0],
  [255, 0, 0],
] as const;

function baseInput(overrides: Partial<MinimapInput>): MinimapInput {
  return {
    map,
    size: map,
    terrain: new Uint8Array(16),
    fog: new Uint8Array(16).fill(2),
    entities: [],
    viewerOwner: 0,
    ownerColors: colors,
    ...overrides,
  };
}

const pixel = (buf: Uint8ClampedArray, x: number, y: number): number[] => {
  const i = (y * map.width + x) * 4;
  return [buf[i] ?? -1, buf[i + 1] ?? -1, buf[i + 2] ?? -1, buf[i + 3] ?? -1];
};

describe("renderMinimap", () => {
  it("returns w*h*4 bytes", () => {
    const out = renderMinimap(baseInput({ size: { width: 8, height: 2 } }));
    expect(out).toBeInstanceOf(Uint8ClampedArray);
    expect(out).toHaveLength(8 * 2 * 4);
  });

  it("uses distinct terrain colours for sand, rock and glint", () => {
    const terrain = new Uint8Array(16);
    terrain[1] = 1;
    terrain[2] = 2;
    const out = renderMinimap(baseInput({ terrain }));
    const colours = [pixel(out, 0, 0), pixel(out, 1, 0), pixel(out, 2, 0)].map(String);
    expect(new Set(colours).size).toBe(3);
    expect(pixel(out, 0, 0)[3]).toBe(255);
  });

  it("paints hidden cells black and dims explored cells", () => {
    const fog = new Uint8Array(16).fill(2);
    fog[0] = 0;
    fog[1] = 1;
    const out = renderMinimap(baseInput({ fog }));
    const visible = pixel(out, 2, 0);
    const explored = pixel(out, 1, 0);
    expect(pixel(out, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(explored[0]).toBeLessThan(visible[0] ?? 0);
    expect(explored[3]).toBe(255);
  });

  it("draws owned dots in the owner colour even in explored cells", () => {
    const fog = new Uint8Array(16).fill(1);
    const out = renderMinimap(baseInput({ fog, entities: [{ x: 2, y: 3, owner: 0 }] }));
    expect(pixel(out, 2, 3)).toEqual([0, 255, 0, 255]);
  });

  it("draws enemy dots only in visible cells", () => {
    const fog = new Uint8Array(16).fill(1);
    fog[5] = 2;
    const entities = [
      { x: 1, y: 1, owner: 1 },
      { x: 3, y: 3, owner: 1 },
    ];
    const out = renderMinimap(baseInput({ fog, entities }));
    expect(pixel(out, 1, 1)).toEqual([255, 0, 0, 255]);
    expect(pixel(out, 3, 3)).not.toEqual([255, 0, 0, 255]);
  });
});
