import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import type { Sim } from "../../src/sim/tick";
import type { SimEvent } from "../../src/sim/world";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const PLAYER = 0;
const SEED = 42;
const LEAVE_FIELD_TICKS = 100;
const BUILD_LIMIT_TICKS = 2000;
const WATCH_TICKS = 300;
const RING = { left: 10, right: 14, top: 79, bottom: 82 };
const GAP_COLUMN = RING.left;
const SEAL_AT = { x: 9, y: 80 };
const OPEN_GROUND_AT = { x: 15, y: 76 };

function newGame(): Sim {
  return createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: SEED },
    level,
  );
}

function isRefineryTile(x: number, y: number): boolean {
  return x >= 11 && x <= 13 && y >= 80 && y <= 81;
}

function leaveOnlyTheWestGap(sim: Sim): void {
  for (let y = RING.top; y <= RING.bottom; y++) {
    for (let x = RING.left; x <= RING.right; x++) {
      const isGap = x === GAP_COLUMN && (y === 80 || y === 81);
      if (!isGap && !isRefineryTile(x, y))
        spawnShipped(sim, defs, "emplacement", { owner: PLAYER, x, y });
    }
  }
}

function fillTiles(sim: Sim, tiles: readonly { x: number; y: number }[]): void {
  for (const { x, y } of tiles) spawnShipped(sim, defs, "emplacement", { owner: PLAYER, x, y });
}

function ringAround(
  origin: { x: number; y: number },
  size: { w: number; h: number },
): { x: number; y: number }[] {
  const tiles: { x: number; y: number }[] = [];
  for (let y = origin.y - 1; y < origin.y + size.h + 1; y++) {
    for (let x = origin.x - 1; x < origin.x + size.w + 1; x++) {
      const inside =
        x >= origin.x && x < origin.x + size.w && y >= origin.y && y < origin.y + size.h;
      if (!inside) tiles.push({ x, y });
    }
  }
  return tiles;
}

function isPlantReady(sim: Sim): boolean {
  const plant = defs.structure("power")?.index;
  return sim.world.production.items.some((item) => item.index === plant && item.ready);
}

function placePlant(sim: Sim, at: { x: number; y: number }): SimEvent[] {
  sim.submit({ type: "queueStructure", player: PLAYER, structureId: "power" }, PLAYER);
  for (let tick = 0; tick < BUILD_LIMIT_TICKS && !isPlantReady(sim); tick++) sim.step();
  sim.submit({ type: "placeStructure", player: PLAYER, structureId: "power", ...at }, PLAYER);
  return sim.step();
}

function rejections(events: readonly SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

describe("a player's structure may not seal its own refinery", () => {
  it("rejects a structure that closes the last way out of the dock ring", () => {
    const sim = newGame();
    leaveOnlyTheWestGap(sim);
    expect(rejections(placePlant(sim, SEAL_AT))).toEqual(["blocksRefineryDock"]);
  });

  it("accepts the same structure on open ground away from the dock ring", () => {
    const sim = newGame();
    leaveOnlyTheWestGap(sim);
    expect(rejections(placePlant(sim, OPEN_GROUND_AT))).toEqual([]);
  });

  it("names the reason when the structure is not ready yet, not the dock ring", () => {
    const sim = newGame();
    leaveOnlyTheWestGap(sim);
    sim.submit(
      { type: "placeStructure", player: PLAYER, structureId: "power", ...SEAL_AT },
      PLAYER,
    );
    expect(rejections(sim.step())).toEqual(["notReady"]);
  });

  it("accepts a structure that is not a refinery in a pocket with no way out", () => {
    const sim = newGame();
    const pocket = { x: 16, y: 76 };
    fillTiles(sim, ringAround(pocket, { w: 2, h: 2 }));
    expect(rejections(placePlant(sim, pocket))).toEqual([]);
  });

  it("does not stop the player building once the refinery ring is already shut", () => {
    const sim = newGame();
    fillTiles(sim, ringAround({ x: 11, y: 80 }, { w: 3, h: 2 }));
    expect(rejections(placePlant(sim, OPEN_GROUND_AT))).toEqual([]);
  });

  it("keeps the harvesters delivering after the player builds around the refinery", () => {
    const sim = newGame();
    for (let tick = 0; tick < LEAVE_FIELD_TICKS; tick++) sim.step();
    leaveOnlyTheWestGap(sim);
    placePlant(sim, SEAL_AT);
    const before = buildHud(sim.world, PLAYER).supplies;
    for (let tick = 0; tick < WATCH_TICKS; tick++) sim.step();
    expect(buildHud(sim.world, PLAYER).supplies).toBeGreaterThan(before);
  });
});
