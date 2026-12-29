import { describe, expect, it } from "vitest";
import { renderMinimap, type MinimapInput } from "../../src/ui/minimap";

const map = { width: 10, height: 10 };
const OWN = [0, 255, 0] as const;
const ENEMY = [255, 0, 0] as const;
const WHITE = [255, 255, 255, 255];

function inputOf(overrides: Partial<MinimapInput>): MinimapInput {
  return {
    map,
    size: map,
    terrain: new Uint8Array(100),
    fog: new Uint8Array(100).fill(2),
    entities: [],
    viewerOwner: 0,
    ownerColors: [OWN, ENEMY],
    ...overrides,
  };
}

const pixel = (out: Uint8ClampedArray, x: number, y: number): number[] =>
  Array.from(out.slice((y * map.width + x) * 4, (y * map.width + x) * 4 + 4));

describe("minimap camera outline", () => {
  const viewport = [
    { x: 2, y: 2 },
    { x: 7, y: 2 },
    { x: 7, y: 6 },
    { x: 2, y: 6 },
  ];

  it("draws the viewport polygon edges and leaves the inside alone", () => {
    const out = renderMinimap(inputOf({ viewport }));
    for (const [x, y] of [
      [2, 2],
      [5, 2],
      [7, 4],
      [4, 6],
      [2, 4],
    ]) {
      expect(pixel(out, x, y)).toEqual(WHITE);
    }
    expect(pixel(out, 4, 4)).not.toEqual(WHITE);
    expect(pixel(out, 0, 0)).not.toEqual(WHITE);
  });

  it("draws nothing when there is no viewport", () => {
    const out = renderMinimap(inputOf({}));
    expect(
      Array.from({ length: 100 }, (_, i) => pixel(out, i % 10, Math.floor(i / 10))),
    ).not.toContainEqual(WHITE);
  });

  it("draws over entities so the frame stays readable", () => {
    const out = renderMinimap(
      inputOf({ viewport, entities: [{ cellX: 5, cellY: 2, owner: 0, spanW: 1, spanH: 1 }] }),
    );
    expect(pixel(out, 5, 2)).toEqual(WHITE);
  });
});

describe("minimap marker size", () => {
  it("draws an entity as a spanW by spanH block from its cell", () => {
    const out = renderMinimap(
      inputOf({ entities: [{ cellX: 4, cellY: 5, owner: 1, spanW: 3, spanH: 2 }] }),
    );
    for (const x of [4, 5, 6]) {
      for (const y of [5, 6]) expect(pixel(out, x, y)).toEqual([...ENEMY, 255]);
      expect(pixel(out, x, 4)).not.toEqual([...ENEMY, 255]);
      expect(pixel(out, x, 7)).not.toEqual([...ENEMY, 255]);
    }
    expect(pixel(out, 3, 5)).not.toEqual([...ENEMY, 255]);
    expect(pixel(out, 7, 5)).not.toEqual([...ENEMY, 255]);
  });

  it("clips a marker at the right edge instead of wrapping onto the next row", () => {
    const out = renderMinimap(
      inputOf({ entities: [{ cellX: 9, cellY: 4, owner: 0, spanW: 3, spanH: 3 }] }),
    );
    expect(pixel(out, 9, 4)).toEqual([...OWN, 255]);
    expect(pixel(out, 9, 6)).toEqual([...OWN, 255]);
    for (const y of [5, 6, 7]) expect(pixel(out, 0, y)).not.toEqual([...OWN, 255]);
  });

  it("clamps a marker at the map corner and defaults to one pixel", () => {
    const out = renderMinimap(
      inputOf({
        entities: [
          { cellX: 0, cellY: 0, owner: 0, spanW: 3, spanH: 3 },
          { cellX: 8, cellY: 8, owner: 0, spanW: 1, spanH: 1 },
        ],
      }),
    );
    expect(pixel(out, 0, 0)).toEqual([...OWN, 255]);
    expect(pixel(out, 1, 1)).toEqual([...OWN, 255]);
    expect(pixel(out, 8, 8)).toEqual([...OWN, 255]);
    expect(pixel(out, 9, 9)).not.toEqual([...OWN, 255]);
  });
});
