// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountBattleMinimap, type BattleMinimap } from "../../src/game/battleMinimap";
import { entityShape } from "../../src/render/entityShape";
import { FACTION_PALETTE, ownerColor } from "../../src/render/meshes";
import { EntityKind } from "../../src/sim/defs";
import { VISIBLE } from "../../src/shared/fogState";
import { createImageData, putImageData, stubCanvasContext } from "./support/controlsHooks";
import { snapshotOfRows } from "./support/snapshotFixtures";

const WIDTH = 12;
const HEIGHT = 8;
const level = {
  width: WIDTH,
  height: HEIGHT,
  terrain: new Uint8Array(WIDTH * HEIGHT),
  slab: new Uint8Array(WIDTH * HEIGHT),
};
const YARD_FOOTPRINT = { w: 4, h: 4 };
const shapeOf = (_def: number, kind: number): ReturnType<typeof entityShape> =>
  kind === EntityKind.structure ? entityShape("yard", YARD_FOOTPRINT) : entityShape("infantry");
const OWN_CELL = { x: 3, y: 6 };
const ENEMY_CELL = { x: 9, y: 1 };
const rows = [
  { id: 1, x: OWN_CELL.x + 0.5, y: OWN_CELL.y + 0.5, owner: 0 },
  { id: 2, x: ENEMY_CELL.x + 0.5, y: ENEMY_CELL.y + 0.5, owner: 1 },
];

let host: HTMLElement;
let minimap: BattleMinimap;
const onCell = vi.fn();

const toByte = (value: number): number => Math.round(value * 255);
const tint = (owner: number): number[] => [...ownerColor(owner).map(toByte), 255];

function visibleAt(cell: { x: number; y: number }): Uint8Array {
  const vis = new Uint8Array(WIDTH * HEIGHT);
  vis[cell.y * WIDTH + cell.x] = VISIBLE;
  return vis;
}

function lastPixel(cell: { x: number; y: number }): number[] {
  const image = putImageData.mock.calls.at(-1)?.[0] as { data: Uint8ClampedArray };
  const offset = (cell.y * WIDTH + cell.x) * 4;
  return [...image.data.slice(offset, offset + 4)];
}

function canvasOf(): HTMLCanvasElement {
  const canvas = host.querySelector<HTMLCanvasElement>(".ui-minimap");
  if (!canvas) throw new Error("no minimap");
  return canvas;
}

beforeEach(() => {
  stubCanvasContext();
  host = document.createElement("div");
  document.body.append(host);
  minimap = mountBattleMinimap(host, level, onCell, shapeOf);
});

afterEach(() => {
  minimap.dispose();
  document.body.replaceChildren();
  putImageData.mockClear();
  createImageData.mockClear();
  onCell.mockClear();
});

describe("neutral entities on the minimap", () => {
  const WYRM_CELL = { x: 6, y: 4 };
  const wyrm = [{ id: 3, x: WYRM_CELL.x + 0.5, y: WYRM_CELL.y + 0.5, owner: 255 }];

  it("draws a visible wyrm in the neutral colour", () => {
    minimap.update({ ...snapshotOfRows(1, wyrm), vis: visibleAt(WYRM_CELL) });
    expect(lastPixel(WYRM_CELL)).toEqual(tint(-1));
  });

  it("tints a seat beyond the palette like the 3D view, never as neutral", () => {
    const seat = FACTION_PALETTE.length;
    const row = [{ id: 4, x: WYRM_CELL.x + 0.5, y: WYRM_CELL.y + 0.5, owner: seat }];
    minimap.update({ ...snapshotOfRows(1, row), vis: visibleAt(WYRM_CELL) });
    expect(lastPixel(WYRM_CELL)).toEqual(tint(seat));
    expect(lastPixel(WYRM_CELL)).not.toEqual(tint(-1));
  });

  it("keeps a wyrm in fog hidden", () => {
    minimap.update({ ...snapshotOfRows(1, wyrm), vis: new Uint8Array(WIDTH * HEIGHT) });
    expect(lastPixel(WYRM_CELL)).toEqual([0, 0, 0, 255]);
  });
});

describe("battle minimap on a non-square map", () => {
  it("sizes the canvas to the map and draws each unit at its own column and row", () => {
    minimap.update({ ...snapshotOfRows(1, rows), vis: visibleAt(ENEMY_CELL) });
    expect([canvasOf().width, canvasOf().height]).toEqual([WIDTH, HEIGHT]);
    expect(lastPixel(OWN_CELL)).toEqual(tint(0));
    expect(lastPixel(ENEMY_CELL)).toEqual(tint(1));
    expect(lastPixel({ x: OWN_CELL.y, y: OWN_CELL.x })).toEqual([0, 0, 0, 255]);
    expect(lastPixel({ x: 0, y: 0 })).toEqual([0, 0, 0, 255]);
  });

  it("colours each seat exactly as the 3D view tints it", () => {
    minimap.update({ ...snapshotOfRows(1, rows), vis: visibleAt(ENEMY_CELL) });
    expect(lastPixel(OWN_CELL).slice(0, 3)).toEqual(ownerColor(0).map(toByte));
    expect(lastPixel(ENEMY_CELL).slice(0, 3)).toEqual(ownerColor(1).map(toByte));
  });

  it("maps a click to the cell under the pointer on both axes", () => {
    canvasOf().getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: WIDTH * 2, height: HEIGHT * 2 }) as DOMRect;
    canvasOf().dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, clientX: 14, clientY: 10 }),
    );
    expect(onCell).toHaveBeenCalledWith({ x: 7, y: 5 });
  });

  it("suppresses the browser context menu on the minimap", () => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    canvasOf().dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("creates its pixel buffer once and reuses it for every tick", () => {
    minimap.update(snapshotOfRows(1, rows));
    minimap.update(snapshotOfRows(2, rows));
    expect(createImageData).toHaveBeenCalledTimes(1);
    expect(createImageData).toHaveBeenCalledWith(WIDTH, HEIGHT);
    expect(putImageData).toHaveBeenCalledTimes(2);
    expect(putImageData).toHaveBeenNthCalledWith(1, expect.anything(), 0, 0);
    expect(putImageData).toHaveBeenNthCalledWith(2, expect.anything(), 0, 0);
  });

  it("draws a vis grid handed in later over the snapshot's own", () => {
    minimap.update({ ...snapshotOfRows(1, rows), vis: new Uint8Array(WIDTH * HEIGHT) });
    expect(lastPixel(ENEMY_CELL)).not.toEqual(tint(1));
    minimap.setVis(visibleAt(ENEMY_CELL));
    expect(lastPixel(ENEMY_CELL)).toEqual(tint(1));
    expect(putImageData).toHaveBeenCalledTimes(2);
  });
});

describe("minimap marker size and camera outline", () => {
  const WHITE = [255, 255, 255, 255];
  const yard = [{ id: 5, x: 2, y: 2, owner: 0, kind: EntityKind.structure }];
  const unit = [{ id: 6, x: 8.5, y: 5.5, owner: 0, kind: EntityKind.unit }];

  it("draws a structure over its footprint and a unit as a two pixel dot", () => {
    minimap.update(snapshotOfRows(1, [...yard, ...unit]));
    for (const cell of [
      { x: 3, y: 3 },
      { x: 4, y: 4 },
    ]) {
      expect(lastPixel(cell)).toEqual(tint(0));
    }
    expect(lastPixel({ x: 8, y: 5 })).toEqual(tint(0));
    expect(lastPixel({ x: 9, y: 6 })).toEqual(tint(0));
    expect(lastPixel({ x: 10, y: 7 })).toEqual([0, 0, 0, 255]);
  });

  it("outlines the camera view and redraws only when the view changes", () => {
    const corners = [
      { x: 1, y: 1 },
      { x: 10, y: 1 },
      { x: 10, y: 6 },
      { x: 1, y: 6 },
    ];
    minimap.update(snapshotOfRows(1, rows));
    minimap.setView(corners);
    expect(lastPixel({ x: 5, y: 1 })).toEqual(WHITE);
    expect(lastPixel({ x: 1, y: 4 })).toEqual(WHITE);
    const drawn = putImageData.mock.calls.length;
    minimap.setView(corners.map((corner) => ({ ...corner })));
    expect(putImageData).toHaveBeenCalledTimes(drawn);
    minimap.setView(corners.map((corner) => ({ x: corner.x + 1, y: corner.y })));
    expect(putImageData).toHaveBeenCalledTimes(drawn + 1);
  });

  it("keeps the outline across the next tick", () => {
    minimap.update(snapshotOfRows(1, rows));
    minimap.setView([
      { x: 1, y: 1 },
      { x: 10, y: 1 },
      { x: 10, y: 6 },
      { x: 1, y: 6 },
    ]);
    minimap.update(snapshotOfRows(2, rows));
    expect(lastPixel({ x: 5, y: 1 })).toEqual(WHITE);
  });
});

describe("minimap markers follow the snapshots", () => {
  const before = [{ id: 7, x: 2.5, y: 2.5, owner: 0, kind: EntityKind.unit }];
  const after = [{ id: 7, x: 9.5, y: 6.5, owner: 0, kind: EntityKind.unit }];

  it("clears a unit's old dot and draws the new one on the next tick", () => {
    minimap.update(snapshotOfRows(1, before));
    expect(lastPixel({ x: 2, y: 2 })).toEqual(tint(0));
    minimap.update(snapshotOfRows(2, after));
    expect(lastPixel({ x: 2, y: 2 })).not.toEqual(tint(0));
    expect(lastPixel({ x: 9, y: 6 })).toEqual(tint(0));
  });

  it("reuses the marker list for a view change inside one tick", () => {
    const resolve = vi.fn(shapeOf);
    minimap.dispose();
    minimap = mountBattleMinimap(host, level, onCell, resolve);
    minimap.update(snapshotOfRows(1, before));
    const calls = resolve.mock.calls.length;
    minimap.setView([
      { x: 1, y: 1 },
      { x: 5, y: 5 },
    ]);
    minimap.setVis(new Uint8Array(WIDTH * HEIGHT));
    expect(resolve.mock.calls).toHaveLength(calls);
  });

  it("draws a structure as its width by its height", () => {
    const slab = (_def: number, kind: number): ReturnType<typeof entityShape> =>
      kind === EntityKind.structure
        ? entityShape("power", { w: 3, h: 2 })
        : entityShape("infantry");
    minimap.dispose();
    minimap = mountBattleMinimap(host, level, onCell, slab);
    minimap.update(
      snapshotOfRows(1, [{ id: 8, x: 4, y: 3, owner: 0, kind: EntityKind.structure }]),
    );
    for (const cell of [
      { x: 4, y: 3 },
      { x: 6, y: 4 },
      { x: 4, y: 4 },
      { x: 6, y: 3 },
    ]) {
      expect(lastPixel(cell)).toEqual(tint(0));
    }
    for (const cell of [
      { x: 5, y: 2 },
      { x: 5, y: 5 },
      { x: 3, y: 3 },
      { x: 7, y: 3 },
    ]) {
      expect(lastPixel(cell)).toEqual([0, 0, 0, 255]);
    }
  });
});

describe("under-attack pings on the battle minimap", () => {
  const PING_CELL = { x: 5, y: 2 };
  const RED = [255, 40, 40, 255];

  it("draws a red ping at the cell and leaves the rest alone", () => {
    minimap.update({ ...snapshotOfRows(1, rows), vis: visibleAt(ENEMY_CELL) });
    minimap.setPings([PING_CELL]);
    expect(lastPixel(PING_CELL)).toEqual(RED);
    expect(lastPixel({ x: 0, y: 7 })).toEqual([0, 0, 0, 255]);
  });

  it("does not redraw for the same ping cells again", () => {
    minimap.update({ ...snapshotOfRows(1, rows), vis: visibleAt(ENEMY_CELL) });
    minimap.setPings([PING_CELL]);
    const drawn = putImageData.mock.calls.length;
    minimap.setPings([{ ...PING_CELL }]);
    expect(putImageData).toHaveBeenCalledTimes(drawn);
  });

  it("redraws when a ping moves only along y", () => {
    minimap.update({ ...snapshotOfRows(1, rows), vis: visibleAt(ENEMY_CELL) });
    minimap.setPings([PING_CELL]);
    const moved = { x: PING_CELL.x, y: PING_CELL.y + 3 };
    minimap.setPings([moved]);
    expect(lastPixel(moved)).toEqual(RED);
  });

  it("clears the ping when it is removed", () => {
    minimap.update({ ...snapshotOfRows(1, rows), vis: visibleAt(ENEMY_CELL) });
    minimap.setPings([PING_CELL]);
    minimap.setPings([]);
    expect(lastPixel(PING_CELL)).not.toEqual(RED);
  });
});
