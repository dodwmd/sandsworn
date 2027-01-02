import { describe, expect, it } from "vitest";
import { renderMinimap, type MinimapInput } from "../../src/ui/minimap";
import { advancePings } from "../../src/ui/minimapPing";
import type { AudioEvent } from "../../src/ui/audioEvents";
import { wyrmSignals, type WyrmSignal } from "../../src/ui/wyrmAlerts";
import { sign, warning } from "./support/alertFixtures";

const signalsOf = (...events: AudioEvent[]): WyrmSignal[] => wyrmSignals(events);

describe("advancePings", () => {
  it("adds a ping at the event location that expires after the duration", () => {
    const pings = advancePings([], signalsOf(sign(3, 4)), 50, 10);
    expect(pings).toEqual([{ x: 3, y: 4, expiresAtTick: 60 }]);
    expect(advancePings(pings, [], 50, 59)).toHaveLength(1);
    expect(advancePings(pings, [], 50, 60)).toEqual([]);
  });

  it("uses the given lifetime", () => {
    expect(advancePings([], signalsOf(sign(1, 1)), 7, 10)).toEqual([
      { x: 1, y: 1, expiresAtTick: 17 },
    ]);
    expect(advancePings([], signalsOf(warning(1, 1)), 300, 0)[0]?.expiresAtTick).toBe(300);
  });

  it("refreshes a repeated event at the same cell instead of stacking", () => {
    const first = advancePings([], signalsOf(sign(3, 4)), 50, 10);
    const again = advancePings(first, signalsOf(warning(3.5, 4.2), sign(3, 4)), 50, 30);
    expect(again).toEqual([{ x: 3, y: 4, expiresAtTick: 80 }]);
  });

  it("keeps pings that differ only in x or only in y", () => {
    expect(advancePings([], signalsOf(sign(1, 1), sign(8, 1)), 50, 0)).toHaveLength(2);
    expect(advancePings([], signalsOf(sign(1, 1), sign(1, 8)), 50, 0)).toHaveLength(2);
    const old = advancePings([], signalsOf(sign(2, 3)), 50, 0);
    expect(advancePings(old, signalsOf(sign(2, 9)), 50, 1)).toHaveLength(2);
    expect(advancePings(old, signalsOf(sign(9, 3)), 50, 1)).toHaveLength(2);
  });

  it("ignores other events, redacted locations and non-finite coordinates", () => {
    const events = [
      { type: "buildComplete", x: 1, y: 1 },
      { type: "wyrmWarning" },
      sign(NaN, 1),
      sign(1, Infinity),
      sign(-Infinity, 1),
    ];
    expect(advancePings([], signalsOf(...events), 50, 0)).toEqual([]);
  });
});

describe("advancePings from plain sites", () => {
  it("pings any located site, not only wyrm signals", () => {
    expect(advancePings([], [{ x: 6, y: 2 }], 40, 3)).toEqual([{ x: 6, y: 2, expiresAtTick: 43 }]);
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
  const RED = [255, 40, 40];
  const pixel = (out: Uint8ClampedArray, x: number, y: number): number[] =>
    Array.from(out.slice((y * 10 + x) * 4, (y * 10 + x) * 4 + 3));
  const redCells = (out: Uint8ClampedArray): string[] =>
    Array.from({ length: 100 }, (_, i) => [i % 10, Math.floor(i / 10)] as const)
      .filter(([x, y]) => pixel(out, x, y).join() === RED.join())
      .map(([x, y]) => `${x},${y}`);

  it("paints a five pixel cross and leaves other cells as terrain", () => {
    const plain = renderMinimap(base);
    const pinged = renderMinimap({ ...base, pings: [{ x: 5, y: 5 }] });
    expect(redCells(pinged)).toEqual(["5,4", "4,5", "5,5", "6,5", "5,6"]);
    expect(redCells(plain)).toEqual([]);
    expect(pixel(pinged, 0, 0)).toEqual(pixel(plain, 0, 0));
  });

  it("draws the ping over an entity on the same cell", () => {
    const unit = { cellX: 5, cellY: 5, owner: 0, spanW: 1, spanH: 1 };
    const out = renderMinimap({
      ...base,
      entities: [unit],
      ownerColors: [[10, 200, 10]],
      pings: [{ x: 5, y: 5 }],
    });
    expect(pixel(out, 5, 5)).toEqual(RED);
  });

  it("clips a corner ping without wrapping into the neighbouring row", () => {
    expect(redCells(renderMinimap({ ...base, pings: [{ x: 0, y: 0 }] }))).toEqual([
      "0,0",
      "1,0",
      "0,1",
    ]);
    expect(redCells(renderMinimap({ ...base, pings: [{ x: 9, y: 9 }] }))).toEqual([
      "9,8",
      "8,9",
      "9,9",
    ]);
  });

  it("clips a side ping without wrapping into the next or previous row", () => {
    expect(redCells(renderMinimap({ ...base, pings: [{ x: 9, y: 4 }] }))).toEqual([
      "9,3",
      "8,4",
      "9,4",
      "9,5",
    ]);
    expect(redCells(renderMinimap({ ...base, pings: [{ x: 0, y: 4 }] }))).toEqual([
      "0,3",
      "0,4",
      "1,4",
      "0,5",
    ]);
  });
});
