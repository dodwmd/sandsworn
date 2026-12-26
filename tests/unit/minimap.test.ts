import { describe, expect, it } from "vitest";
import {
  cameraViewportCorners,
  cellToPixel,
  minimapToWorld,
  pixelToCell,
  renderMinimap,
  worldToMinimap,
  type MinimapInput,
} from "../../src/ui/minimap";

const wideMap = { width: 8, height: 4 };
const wideMinimap = { width: 16, height: 8 };

const axisSizes = Array.from({ length: 20 }, (_, i) => i + 1);
const sizePairs = axisSizes.flatMap((mapExtent) =>
  axisSizes.map((minimapExtent) => [mapExtent, minimapExtent] as const),
);

describe("axis transforms", () => {
  it.each(sizePairs)("map %i on minimap %i stays in bounds and round-trips", (n, m) => {
    for (let p = 0; p < m; p++) {
      const cell = pixelToCell(p, m, n);
      expect(cell).toBeGreaterThanOrEqual(0);
      expect(cell).toBeLessThan(n);
      if (n >= m) expect(cellToPixel(cell, n, m)).toBe(p);
    }
    for (let c = 0; c < n; c++) {
      const pixel = cellToPixel(c, n, m);
      expect(pixel).toBeGreaterThanOrEqual(0);
      expect(pixel).toBeLessThan(m);
      if (m >= n) expect(pixelToCell(pixel, m, n)).toBe(c);
    }
  });
});

describe("minimap transforms", () => {
  it("round-trips a world cell through a non-square minimap", () => {
    for (let y = 0; y < wideMap.height; y++) {
      for (let x = 0; x < wideMap.width; x++) {
        const px = worldToMinimap({ x, y }, wideMap, wideMinimap);
        expect(minimapToWorld(px, wideMap, wideMinimap)).toEqual({ x, y });
      }
    }
  });

  it("maps a map larger than the minimap to exact cells and pixels", () => {
    const big = { width: 10, height: 6 };
    const small = { width: 4, height: 3 };
    expect(worldToMinimap({ x: 9, y: 5 }, big, small)).toEqual({ x: 3, y: 2 });
    expect(worldToMinimap({ x: 5, y: 3 }, big, small)).toEqual({ x: 2, y: 1 });
    expect(worldToMinimap({ x: 2, y: 1 }, big, small)).toEqual({ x: 0, y: 0 });
    expect(minimapToWorld({ x: 1, y: 1 }, big, small)).toEqual({ x: 3, y: 2 });
    expect(minimapToWorld({ x: 3, y: 2 }, big, small)).toEqual({ x: 8, y: 4 });
  });

  it("maps a smaller map onto a larger minimap with a fractional ratio", () => {
    const tiny = { width: 3, height: 3 };
    const large = { width: 5, height: 7 };
    expect(worldToMinimap({ x: 1, y: 1 }, tiny, large)).toEqual({ x: 2, y: 3 });
    expect(worldToMinimap({ x: 2, y: 2 }, tiny, large)).toEqual({ x: 4, y: 5 });
    expect(minimapToWorld({ x: 2, y: 3 }, tiny, large)).toEqual({ x: 1, y: 1 });
    expect(minimapToWorld({ x: 4, y: 6 }, tiny, large)).toEqual({ x: 2, y: 2 });
  });

  it("clamps out-of-range inputs to bounds", () => {
    expect(worldToMinimap({ x: -5, y: 99 }, wideMap, wideMinimap)).toEqual({ x: 0, y: 7 });
    expect(minimapToWorld({ x: 100, y: -3 }, wideMap, wideMinimap)).toEqual({ x: 7, y: 0 });
  });

  it("maps a click to the camera target cell", () => {
    expect(minimapToWorld({ x: 8, y: 4 }, wideMap, wideMinimap)).toEqual({ x: 4, y: 2 });
  });

  it("returns the four viewport corners using the inclusive last cell", () => {
    const corners = cameraViewportCorners(
      { x: 1, y: 1, width: 4, height: 2 },
      wideMap,
      wideMinimap,
    );
    expect(corners).toEqual([
      { x: 2, y: 2 },
      { x: 8, y: 2 },
      { x: 8, y: 4 },
      { x: 2, y: 4 },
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
    expect(visible).toEqual([214, 183, 118, 255]);
    expect(explored).toEqual([107, 91, 59, 255]);
  });

  it("draws owned dots in the owner colour even in explored cells", () => {
    const fog = new Uint8Array(16).fill(1);
    const out = renderMinimap(baseInput({ fog, entities: [{ cellX: 2, cellY: 3, owner: 0 }] }));
    expect(pixel(out, 2, 3)).toEqual([0, 255, 0, 255]);
  });

  it("draws enemy dots only in visible cells", () => {
    const fog = new Uint8Array(16).fill(1);
    fog[5] = 2;
    const entities = [
      { cellX: 1, cellY: 1, owner: 1 },
      { cellX: 3, cellY: 3, owner: 1 },
    ];
    const out = renderMinimap(baseInput({ fog, entities }));
    expect(pixel(out, 1, 1)).toEqual([255, 0, 0, 255]);
    expect(pixel(out, 3, 3)).toEqual([107, 91, 59, 255]);
  });

  it("draws an owned dot in a hidden cell", () => {
    const fog = new Uint8Array(16);
    const out = renderMinimap(baseInput({ fog, entities: [{ cellX: 0, cellY: 0, owner: 0 }] }));
    expect(pixel(out, 0, 0)).toEqual([0, 255, 0, 255]);
  });

  it("does not draw an enemy in a hidden cell", () => {
    const fog = new Uint8Array(16);
    const out = renderMinimap(baseInput({ fog, entities: [{ cellX: 0, cellY: 0, owner: 1 }] }));
    expect(pixel(out, 0, 0)).toEqual([0, 0, 0, 255]);
  });

  it("ignores entities whose owner has no colour, including negative owners", () => {
    const entities = [
      { cellX: 0, cellY: 0, owner: -1 },
      { cellX: 1, cellY: 0, owner: 5 },
    ];
    const out = renderMinimap(baseInput({ entities }));
    expect(pixel(out, 0, 0)).toEqual([214, 183, 118, 255]);
    expect(pixel(out, 1, 0)).toEqual([214, 183, 118, 255]);
  });

  describe("when the map and minimap sizes differ", () => {
    const sand = [214, 183, 118, 255];
    const rock = [110, 96, 86, 255];
    const glint = [232, 120, 40, 255];
    const dimSand = [107, 91, 59, 255];
    const dimRock = [55, 48, 43, 255];
    const dimGlint = [116, 60, 20, 255];
    const enemy = [255, 0, 0, 255];

    const at = (buf: Uint8ClampedArray, width: number, x: number, y: number): number[] =>
      Array.from(buf.slice((y * width + x) * 4, (y * width + x) * 4 + 4));

    const rows = (buf: Uint8ClampedArray, size: { width: number; height: number }): number[][][] =>
      Array.from({ length: size.height }, (_, y) =>
        Array.from({ length: size.width }, (_, x) => at(buf, size.width, x, y)),
      );

    it("renders a 3x2 map on a 5x3 minimap with exact colours", () => {
      const out = renderMinimap({
        map: { width: 3, height: 2 },
        size: { width: 5, height: 3 },
        terrain: Uint8Array.from([0, 1, 2, 0, 1, 2]),
        fog: Uint8Array.from([2, 2, 2, 1, 1, 1]),
        entities: [],
        viewerOwner: 0,
        ownerColors: colors,
      });
      expect(rows(out, { width: 5, height: 3 })).toEqual([
        [sand, sand, rock, rock, glint],
        [sand, sand, rock, rock, glint],
        [dimSand, dimSand, dimRock, dimRock, dimGlint],
      ]);
    });

    it("renders a 7x2 map on a 3x5 minimap and draws a visible enemy in the last row", () => {
      const fog = new Uint8Array(14).fill(1);
      fog[13] = 2;
      const out = renderMinimap({
        map: { width: 7, height: 2 },
        size: { width: 3, height: 5 },
        terrain: Uint8Array.from({ length: 14 }, (_, i) => i % 3),
        fog,
        entities: [{ cellX: 6, cellY: 1, owner: 1 }],
        viewerOwner: 0,
        ownerColors: colors,
      });
      expect(rows(out, { width: 3, height: 5 })).toEqual([
        [dimSand, dimSand, dimGlint],
        [dimSand, dimSand, dimGlint],
        [dimSand, dimSand, dimGlint],
        [dimRock, dimRock, enemy],
        [dimRock, dimRock, dimSand],
      ]);
    });

    it("renders a tall 2x4 map on a 3x3 minimap and looks up fog for an enemy in the last row", () => {
      const fog = new Uint8Array(8).fill(1);
      fog[7] = 2;
      const out = renderMinimap({
        map: { width: 2, height: 4 },
        size: { width: 3, height: 3 },
        terrain: Uint8Array.from({ length: 8 }, (_, i) => i % 3),
        fog,
        entities: [{ cellX: 1, cellY: 3, owner: 1 }],
        viewerOwner: 0,
        ownerColors: colors,
      });
      expect(rows(out, { width: 3, height: 3 })).toEqual([
        [dimSand, dimSand, dimRock],
        [dimRock, dimRock, dimGlint],
        [dimSand, dimSand, enemy],
      ]);
    });
  });
});
