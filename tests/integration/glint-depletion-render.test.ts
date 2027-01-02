import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import {
  applyGlintChanges,
  createGlintLedger,
  fullGlintOf,
  type GlintLedger,
} from "../../src/game/glintLedger";
import { levelTerrain, type LevelTerrain } from "../../src/game/levelTerrain";
import { buildTerrainColors, TERRAIN_COLORS } from "../../src/render/terrainData";
import { renderMinimap } from "../../src/ui/minimap";
import { VISIBLE } from "../../src/shared/fogState";
import { GlintMemory } from "../../src/worker/glintMemory";
import { SnapshotMemory } from "../../src/worker/snapshotMemory";
import type { Sim } from "../../src/sim/tick";
import { createDefLookup } from "../../src/sim/defs";
import { GLINT_CODE } from "../../src/shared/terrainCodes";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const [field] = level.glintFields;
const MAX_TICKS = 1500;
const NEXT_TILE_TICKS = 40;
const SAND_CODE = 0;
const VERTEX_COLOR_FLOATS = 4;
const TILE_COLOR_FLOATS = 4 * VERTEX_COLOR_FLOATS;

function miningSim(): Sim {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
    level,
  );
  spawnShipped(sim, defs, "refinery", { owner: 0, x: 26, y: 76 });
  const harvester = spawnShipped(sim, defs, "harvester", { owner: 0, x: 26, y: 72 });
  sim.submit({ type: "harvest", unitIds: [harvester], x: field.x, y: field.y }, 0);
  return sim;
}

function minedOutTile(sim: Sim, original: LevelTerrain): number | undefined {
  const { glints } = sim.world.grid;
  const { width } = original;
  const radius = field.radius;
  return Array.from(glints, (_, tile) => tile).find((tile) => {
    const near = Math.max(
      Math.abs((tile % width) - field.x),
      Math.abs(Math.floor(tile / width) - field.y),
    );
    return glints[tile] === 0 && near <= radius && original.terrain[tile] === GLINT_CODE;
  });
}

const MINIMAP_SAND = [214, 183, 118, 255];
const GLINT_RED = TERRAIN_COLORS[GLINT_CODE][1];

function minimapPixel(shown: LevelTerrain, vis: Uint8Array, tile: number): number[] {
  const size = { width: shown.width, height: shown.height };
  const pixels = renderMinimap({
    map: size,
    size,
    terrain: shown.terrain,
    fog: vis,
    entities: [],
    viewerOwner: 0,
    ownerColors: [],
  });
  return Array.from(pixels.subarray(tile * 4, tile * 4 + 4));
}

function partlyMinedTiles(sim: Sim, ledger: GlintLedger, colors: Float32Array): boolean {
  const { glints } = sim.world.grid;
  const shaded = Array.from(glints, (amount, tile) => ({ amount, tile })).filter(
    ({ amount, tile }) =>
      amount > 0 && amount < ledger.full[tile] && ledger.amounts[tile] === amount,
  );
  return (
    shaded.length > 0 &&
    shaded.every(({ tile }) => {
      const green = drawnColor(colors, tile)[1];
      return green > GLINT_RED && green < TERRAIN_COLORS[SAND_CODE][1];
    })
  );
}

function drawnColor(colors: Float32Array, tile: number): number[] {
  const first = tile * TILE_COLOR_FLOATS;
  return Array.from(colors.subarray(first, first + VERTEX_COLOR_FLOATS));
}

describe("glint the sim has mined out is drawn as sand", () => {
  it("draws every seen tile from the sim amount, and an emptied tile as sand also on the minimap", () => {
    const sim = miningSim();
    const shown = levelTerrain(level);
    const original = levelTerrain(level);
    const ledger = createGlintLedger(shown, fullGlintOf(level));
    const memory = new SnapshotMemory();
    let tile: number | undefined;
    let vis: Uint8Array = new Uint8Array(0);
    let emptiedAt = MAX_TICKS;
    for (let tick = 0; tick < Math.min(MAX_TICKS, emptiedAt + NEXT_TILE_TICKS); tick++) {
      const { message } = buildSnapshot(sim, sim.step(), 0, memory);
      applyGlintChanges(ledger, shown, message.glint);
      ({ vis } = message);
      tile ??= minedOutTile(sim, original);
      if (tile !== undefined && emptiedAt === MAX_TICKS) emptiedAt = tick;
    }
    if (tile === undefined) throw new Error("the harvester never emptied a tile");
    const colors = buildTerrainColors(shown.terrain, shown.slab, ledger);
    expect(vis[tile]).toBe(VISIBLE);
    expect(shown.terrain[tile]).toBe(SAND_CODE);
    expect(drawnColor(colors, tile)).toEqual(Array.from(TERRAIN_COLORS[SAND_CODE]));
    expect(minimapPixel(shown, vis, tile)).toEqual(MINIMAP_SAND);
    expect(partlyMinedTiles(sim, ledger, colors)).toBe(true);
  });

  it("draws every glint tile of an untouched level at full strength, whichever field it is in", () => {
    const sim = miningSim();
    const shown = levelTerrain(level);
    const full = fullGlintOf(level);
    const ledger = createGlintLedger(shown, full);
    applyGlintChanges(ledger, shown, new GlintMemory().changes(sim.world.grid, new Uint8Array(0)));
    const colors = buildTerrainColors(shown.terrain, shown.slab, ledger);
    const glintTiles = Array.from(full, (amount, tile) => ({ amount, tile })).filter(
      ({ amount }) => amount > 0,
    );
    expect(new Set(glintTiles.map(({ amount }) => amount)).size).toBeGreaterThan(1);
    for (const { tile } of glintTiles) {
      expect(drawnColor(colors, tile)).toEqual(Array.from(TERRAIN_COLORS[GLINT_CODE]));
    }
  });
});
