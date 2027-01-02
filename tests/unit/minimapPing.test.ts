import { describe, expect, it } from "vitest";
import { renderMinimap, type MinimapInput } from "../../src/ui/minimap";
import { advancePings } from "../../src/ui/minimapPing";
import { sign, warning } from "./support/alertFixtures";

describe("advancePings", () => {
  it("adds a ping at the event location that expires after the duration", () => {
    const pings = advancePings([], [sign(3, 4)], 50, 10);
    expect(pings).toEqual([{ x: 3, y: 4, expiresAtTick: 60 }]);
    expect(advancePings(pings, [], 50, 59)).toHaveLength(1);
    expect(advancePings(pings, [], 50, 60)).toEqual([]);
  });

  it("refreshes a repeated event at the same cell instead of stacking", () => {
    const first = advancePings([], [sign(3, 4)], 50, 10);
    const again = advancePings(first, [warning(3.5, 4.2), sign(3, 4)], 50, 30);
    expect(again).toEqual([{ x: 3.5, y: 4.2, expiresAtTick: 80 }]);
  });

  it("keeps pings at different cells", () => {
    const pings = advancePings([], [sign(1, 1), sign(8, 8)], 50, 0);
    expect(pings).toHaveLength(2);
  });

  it("ignores other events, redacted locations and bad numbers", () => {
    const events = [{ type: "buildComplete", x: 1, y: 1 }, { type: "wyrmWarning" }, sign(NaN, 1)];
    expect(advancePings([], events, 50, 0)).toEqual([]);
  });
});

describe("renderMinimap pings", () => {
  const base: MinimapInput = {
    map: { width: 10, height: 10 },
    size: { width: 10, height: 10 },
    terrain: new Uint8Array(100),
    fog: new Uint8Array(100).fill(2),
    entities: [],
    viewerOwner: 0,
    ownerColors: [],
  };
  const pixel = (out: Uint8ClampedArray, x: number, y: number): number[] =>
    Array.from(out.slice((y * 10 + x) * 4, (y * 10 + x) * 4 + 3));

  it("paints the ping and leaves other cells as terrain", () => {
    const plain = renderMinimap(base);
    const pinged = renderMinimap({ ...base, pings: [{ x: 5, y: 5 }] });
    expect(pixel(pinged, 5, 5)).toEqual([255, 40, 40]);
    expect(pixel(plain, 5, 5)).not.toEqual([255, 40, 40]);
    expect(pixel(pinged, 0, 0)).toEqual(pixel(plain, 0, 0));
  });

  it("clips a ping at the map edge", () => {
    expect(() => renderMinimap({ ...base, pings: [{ x: 0, y: 0 }] })).not.toThrow();
  });
});
