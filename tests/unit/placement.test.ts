import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { canPlaceSlab, canPlaceStructure } from "../../src/sim/placement";
import { Grid } from "../../src/sim/terrain";
import type { Sim } from "../../src/sim/tick";
import {
  addSlab,
  addStructure,
  entitiesOfDef,
  itemsOf,
  makeProduction,
  queueStructure,
  send,
  stepAll,
  supplies,
} from "./support/productionFixture";

const W = 7;
const H = 5;

function slabbedGrid(x0: number, y0: number, w: number, h: number): Grid {
  const g = new Grid(W, H);
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      g.setTerrain(x, y, "rock");
      g.setSlab(x, y, true);
    }
  }
  return g;
}

const never = (): boolean => false;

describe("canPlaceSlab", () => {
  it("accepts bare rock", () => {
    const g = new Grid(W, H);
    g.setTerrain(5, 3, "rock");
    expect(canPlaceSlab(g, 5, 3)).toEqual({ ok: true });
  });
  it("rejects sand and glint as notRock", () => {
    const g = new Grid(W, H);
    g.setGlint(2, 4, 50);
    expect(canPlaceSlab(g, 1, 1)).toEqual({ ok: false, reason: "notRock" });
    expect(canPlaceSlab(g, 2, 4)).toEqual({ ok: false, reason: "notRock" });
  });
  it("rejects an existing slab as alreadySlab", () => {
    const g = slabbedGrid(3, 2, 1, 1);
    expect(canPlaceSlab(g, 3, 2)).toEqual({ ok: false, reason: "alreadySlab" });
  });
  it("reports notRock before alreadySlab on a slabbed sand tile", () => {
    const g = new Grid(W, H);
    g.setSlab(4, 2, true);
    expect(canPlaceSlab(g, 4, 2)).toEqual({ ok: false, reason: "notRock" });
  });
  it("rejects every side out of bounds, accepts the corner tiles", () => {
    const g = new Grid(W, H);
    g.setTerrain(W - 1, H - 1, "rock");
    g.setTerrain(0, 0, "rock");
    const oob = { ok: false, reason: "outOfBounds" };
    expect(canPlaceSlab(g, -1, 0)).toEqual(oob);
    expect(canPlaceSlab(g, 0, -1)).toEqual(oob);
    expect(canPlaceSlab(g, W, 0)).toEqual(oob);
    expect(canPlaceSlab(g, 0, H)).toEqual(oob);
    expect(canPlaceSlab(g, W - 1, H - 1)).toEqual({ ok: true });
    expect(canPlaceSlab(g, 0, 0)).toEqual({ ok: true });
  });
  it("distinguishes x from y on a non-square grid", () => {
    const g = new Grid(W, H);
    g.setTerrain(6, 1, "rock");
    expect(canPlaceSlab(g, 6, 1)).toEqual({ ok: true });
    expect(canPlaceSlab(g, 1, 6)).toEqual({ ok: false, reason: "outOfBounds" });
  });
});

describe("canPlaceStructure", () => {
  it("accepts a fully slabbed footprint", () => {
    const g = slabbedGrid(2, 1, 3, 2);
    expect(canPlaceStructure(g, { x: 2, y: 1, w: 3, h: 2 }, never)).toEqual({ ok: true });
  });
  it("rejects bare rock with every footprint tile listed ascending", () => {
    const g = new Grid(W, H);
    for (let y = 1; y < 3; y++) for (let x = 2; x < 5; x++) g.setTerrain(x, y, "rock");
    const r = canPlaceStructure(g, { x: 2, y: 1, w: 3, h: 2 }, never);
    expect(r).toEqual({ ok: false, reason: "noSlab", tiles: [9, 10, 11, 16, 17, 18] });
  });
  it("lists only the unslabbed tiles of a partial footprint", () => {
    const g = slabbedGrid(2, 1, 3, 2);
    g.setSlab(4, 1, false);
    g.setSlab(2, 2, false);
    const r = canPlaceStructure(g, { x: 2, y: 1, w: 3, h: 2 }, never);
    expect(r).toEqual({ ok: false, reason: "noSlab", tiles: [11, 16] });
  });
  it("rejects each footprint corner and edge individually", () => {
    const spots: [number, number][] = [
      [2, 1],
      [4, 1],
      [2, 2],
      [4, 2],
      [3, 1],
      [3, 2],
    ];
    for (const [cx, cy] of spots) {
      const g = slabbedGrid(2, 1, 3, 2);
      g.setSlab(cx, cy, false);
      const r = canPlaceStructure(g, { x: 2, y: 1, w: 3, h: 2 }, never);
      expect(r).toEqual({ ok: false, reason: "noSlab", tiles: [g.idx(cx, cy)] });
    }
  });
  it("ignores slabs just outside the footprint", () => {
    const g = slabbedGrid(1, 0, 5, 4);
    g.setSlab(2, 1, false);
    expect(canPlaceStructure(g, { x: 3, y: 1, w: 2, h: 2 }, never)).toEqual({ ok: true });
    expect(canPlaceStructure(g, { x: 1, y: 1, w: 2, h: 2 }, never)).toEqual({
      ok: false,
      reason: "noSlab",
      tiles: [9],
    });
  });
  it("rejects occupied tiles ascending and queries every footprint tile", () => {
    const g = slabbedGrid(2, 1, 3, 2);
    const seen: number[] = [];
    const r = canPlaceStructure(g, { x: 2, y: 1, w: 3, h: 2 }, (i) => {
      seen.push(i);
      return i === 17 || i === 9;
    });
    expect(r).toEqual({ ok: false, reason: "occupied", tiles: [9, 17] });
    expect([...seen].sort((a, b) => a - b)).toEqual([9, 10, 11, 16, 17, 18]);
  });
  it("reports noSlab over occupied and lists both kinds of tile", () => {
    const g = slabbedGrid(2, 1, 3, 2);
    g.setSlab(3, 2, false);
    const r = canPlaceStructure(g, { x: 2, y: 1, w: 3, h: 2 }, (i) => i === 9);
    expect(r).toEqual({ ok: false, reason: "noSlab", tiles: [9, 17] });
  });
  it("rejects footprints crossing each map edge as outOfBounds", () => {
    const g = slabbedGrid(0, 0, W, H);
    const oob = { ok: false, reason: "outOfBounds", tiles: [] };
    expect(canPlaceStructure(g, { x: -1, y: 1, w: 2, h: 2 }, never)).toEqual(oob);
    expect(canPlaceStructure(g, { x: 1, y: -1, w: 2, h: 2 }, never)).toEqual(oob);
    expect(canPlaceStructure(g, { x: W - 1, y: 1, w: 2, h: 2 }, never)).toEqual(oob);
    expect(canPlaceStructure(g, { x: 1, y: H - 1, w: 2, h: 2 }, never)).toEqual(oob);
  });
  it("accepts footprints flush against the near and far edges", () => {
    const g = slabbedGrid(0, 0, W, H);
    expect(canPlaceStructure(g, { x: W - 2, y: H - 3, w: 2, h: 3 }, never)).toEqual({ ok: true });
    expect(canPlaceStructure(g, { x: 0, y: 0, w: 2, h: 3 }, never)).toEqual({ ok: true });
  });
  it("does not swap width and height", () => {
    const g = slabbedGrid(0, 0, W, H);
    expect(canPlaceStructure(g, { x: 0, y: 0, w: W, h: 1 }, never)).toEqual({ ok: true });
    expect(canPlaceStructure(g, { x: 0, y: 0, w: 1, h: W }, never).ok).toBe(false);
    expect(canPlaceStructure(g, { x: 0, y: 0, w: 1, h: H }, never)).toEqual({ ok: true });
    expect(canPlaceStructure(g, { x: 0, y: 0, w: H + 1, h: 1 }, never)).toEqual({ ok: true });
  });
  it("rejects empty footprints", () => {
    const g = slabbedGrid(0, 0, W, H);
    expect(canPlaceStructure(g, { x: 1, y: 1, w: 0, h: 2 }, never).ok).toBe(false);
    expect(canPlaceStructure(g, { x: 1, y: 1, w: 2, h: 0 }, never).ok).toBe(false);
  });
  it("depends only on the current slab state", () => {
    const g = slabbedGrid(2, 1, 2, 2);
    g.setSlab(2, 1, false);
    expect(canPlaceStructure(g, { x: 2, y: 1, w: 2, h: 2 }, never).ok).toBe(false);
    g.setSlab(2, 1, true);
    expect(canPlaceStructure(g, { x: 2, y: 1, w: 2, h: 2 }, never).ok).toBe(true);
  });
});

describe("placeStructure cost and readiness", () => {
  function readyPlant(): Sim {
    const sim = makeProduction();
    addStructure(sim, "yard", 0, [0, 0]);
    addSlab(sim, { x: 6, y: 6, w: 4, h: 4 });
    queueStructure(sim, "plant");
    stepAll(sim, 10);
    return sim;
  }

  const placePlant = (sim: Sim, x: number, y: number, player = 0): string[] =>
    send(sim, { type: "placeStructure", player, structureId: "plant", x, y }, player);

  it("places the paid structure for the issuer without charging again", () => {
    const sim = readyPlant();
    expect(supplies(sim)).toBe(900);
    expect(placePlant(sim, 6, 6)).toEqual([]);
    const [plant] = entitiesOfDef(sim, "plant");
    const { store } = sim.world;
    expect([store.owner[plant], store.x[plant], store.y[plant], store.hp[plant]]).toEqual([
      0,
      fromInt(6),
      fromInt(6),
      500,
    ]);
    expect(supplies(sim)).toBe(900);
    expect(itemsOf(sim)).toHaveLength(0);
  });

  it("gives the placed structure to the player who paid for it", () => {
    const sim = makeProduction();
    addSlab(sim, { x: 6, y: 6, w: 4, h: 4 });
    queueStructure(sim, "blue-only", 1);
    stepAll(sim, 20);
    const place = {
      type: "placeStructure",
      player: 1,
      structureId: "blue-only",
      x: 6,
      y: 6,
    } as const;
    expect(send(sim, place, 1)).toEqual([]);
    const [placed] = entitiesOfDef(sim, "blue-only");
    expect(sim.world.store.owner[placed]).toBe(1);
  });

  it("rejects placing a structure that was never queued, charging nothing", () => {
    const sim = makeProduction();
    addSlab(sim, { x: 6, y: 6, w: 4, h: 4 });
    expect(placePlant(sim, 6, 6)).toEqual(["notReady"]);
    expect(supplies(sim)).toBe(1000);
  });

  it("rejects placing a structure that is still building", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 0, [0, 0]);
    addSlab(sim, { x: 6, y: 6, w: 4, h: 4 });
    queueStructure(sim, "plant");
    expect(placePlant(sim, 6, 6)).toEqual(["notReady"]);
  });

  it("never lets an unaffordable structure reach placement", () => {
    const sim = makeProduction();
    addStructure(sim, "yard", 0, [0, 0]);
    addSlab(sim, { x: 6, y: 6, w: 4, h: 4 });
    sim.world.players[0].supplies = 99;
    expect(queueStructure(sim, "plant")).toEqual(["notEnoughSupplies"]);
    expect(placePlant(sim, 6, 6)).toEqual(["notReady"]);
    expect(entitiesOfDef(sim, "plant")).toHaveLength(0);
  });

  it("keeps the paid item ready after a footprint off the slab, then accepts a good one", () => {
    const sim = readyPlant();
    expect(placePlant(sim, 12, 12)).toEqual(["invalidTile"]);
    expect(itemsOf(sim)[0].ready).toBe(true);
    expect(placePlant(sim, 8, 8)).toEqual([]);
  });

  it("rejects a footprint that overlaps an existing structure", () => {
    const sim = readyPlant();
    addStructure(sim, "tap", 0, [7, 7]);
    expect(placePlant(sim, 6, 6)).toEqual(["invalidTile"]);
  });

  it("rejects an unknown structure id", () => {
    const sim = readyPlant();
    const unknown = { type: "placeStructure", player: 0, structureId: "nope", x: 6, y: 6 } as const;
    expect(send(sim, unknown)).toEqual(["unknownDefinition"]);
  });

  it("does not let another player place or cancel a refunded item twice", () => {
    const sim = readyPlant();
    const { id } = itemsOf(sim)[0];
    expect(placePlant(sim, 6, 6, 1)).toEqual(["notReady"]);
    placePlant(sim, 6, 6);
    expect(send(sim, { type: "cancelQueue", player: 0, itemId: id })).toEqual(["unknownItem"]);
    expect(supplies(sim)).toBe(900);
  });
});
