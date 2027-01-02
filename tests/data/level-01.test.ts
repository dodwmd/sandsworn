import { describe, expect, it } from "vitest";
import { enemyBuildOrder, enemyWaves } from "../../src/data/enemyPlan";
import { LevelDefSchema, type FactionDef, type LevelDef } from "../../src/data/schema";
import { findFranchiseTerms } from "./franchiseTerms";
import factionData from "../../src/data/factions.json";
import levelData from "../../src/data/levels/level-01.json";
import storyBeats from "../../src/data/story/level-01.json";

type Terrain = "sand" | "rock" | "glint";
type GlintField = LevelDef["glintFields"][number];
interface Point {
  x: number;
  y: number;
}
interface TiledMap {
  width: number;
  height: number;
  tiles: Terrain[];
}

const BASE_PATCH_SIZE = 6;
const START_SLAB_SIDE = 10;
const MIN_START_DISTANCE = 60;
const NEAR_FIELD_DISTANCE = 20;
const MIN_NEARBY_FIELDS = 2;
const MAX_NEARBY_DISTANCE = 60;
const MIN_ISLAND_AREA = 9;
const MIN_ISLANDS = 4;
const MIN_WYRM_DISTANCE = 20;
const NEIGHBOURS = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ dx, dy })));

const level: LevelDef = LevelDefSchema.parse(levelData);
const factions: FactionDef[] = factionData;

function tiledMap(def: LevelDef): TiledMap {
  if (!("tiles" in def.map)) throw new Error("level-01 must use explicit tiles");
  return def.map;
}

const map = tiledMap(level);

function keyOf(p: Point): number {
  return p.y * map.width + p.x;
}

function inBounds({ x, y }: Point): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

function terrainAt(p: Point): Terrain {
  return map.tiles[keyOf(p)];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function allPoints(): Point[] {
  return map.tiles.map((_, i) => ({ x: i % map.width, y: Math.floor(i / map.width) }));
}

function floodFrom(start: Point, accepts: (p: Point) => boolean): Set<number> {
  const seen = new Set<number>([keyOf(start)]);
  const queue = [start];
  for (const current of queue) {
    for (const { dx, dy } of NEIGHBOURS) {
      const next = { x: current.x + dx, y: current.y + dy };
      if (inBounds(next) && !seen.has(keyOf(next)) && accepts(next)) {
        seen.add(keyOf(next));
        queue.push(next);
      }
    }
  }
  return seen;
}

function withinField(p: Point, field: GlintField): boolean {
  return Math.abs(p.x - field.x) <= field.radius && Math.abs(p.y - field.y) <= field.radius;
}

function fieldGlintTiles(field: GlintField): Point[] {
  return allPoints().filter((p) => terrainAt(p) === "glint" && withinField(p, field));
}

function rockPatchAround(start: Point): Point[] {
  const half = BASE_PATCH_SIZE / 2;
  const patch: Point[] = [];
  for (let dy = -half; dy < half; dy++) {
    for (let dx = -half; dx < half; dx++) patch.push({ x: start.x + dx, y: start.y + dy });
  }
  return patch;
}

function rockRegions(): Set<number>[] {
  const claimed = new Set<number>();
  const regions: Set<number>[] = [];
  for (const p of allPoints()) {
    if (terrainAt(p) !== "rock" || claimed.has(keyOf(p))) continue;
    const region = floodFrom(p, (q) => terrainAt(q) === "rock");
    region.forEach((k) => claimed.add(k));
    regions.push(region);
  }
  return regions;
}

function islandAreas(): number[] {
  const startKeys = [level.playerStart, level.enemy.start].map(keyOf);
  return rockRegions()
    .filter((region) => !startKeys.some((k) => region.has(k)))
    .map((region) => region.size);
}

function house(id: string): FactionDef {
  const found = factions.find((f) => f.id === id);
  if (found === undefined) throw new Error(`unknown faction ${id}`);
  return found;
}

function label(p: Point): string {
  return `(${String(p.x)},${String(p.y)})`;
}

describe("level-01 map", () => {
  it("validates against the level schema with explicit tiles", () => {
    expect(level.id).toBe("level-01");
    expect(level.name.trim()).not.toBe("");
    expect(map.width).toBeGreaterThan(0);
    expect(map.height).toBeGreaterThan(0);
  });

  it("has exactly width * height tiles with valid terrain only", () => {
    expect(map.tiles).toHaveLength(map.width * map.height);
    for (const tile of map.tiles) expect(["sand", "rock", "glint"]).toContain(tile);
  });

  it("puts both starts inside the map on rock", () => {
    for (const start of [level.playerStart, level.enemy.start]) {
      expect(inBounds(start)).toBe(true);
      expect(terrainAt(start)).toBe("rock");
    }
  });

  it("keeps the starts distinct and at least 60 tiles apart", () => {
    expect(level.playerStart).not.toEqual(level.enemy.start);
    expect(distance(level.playerStart, level.enemy.start)).toBeGreaterThanOrEqual(
      MIN_START_DISTANCE,
    );
  });

  it("has rock room for a 6x6 slab patch around each start", () => {
    for (const start of [level.playerStart, level.enemy.start]) {
      const patch = rockPatchAround(start);
      expect(patch).toHaveLength(BASE_PATCH_SIZE * BASE_PATCH_SIZE);
      for (const p of patch) {
        expect(inBounds(p), `${label(p)} in bounds`).toBe(true);
        expect(terrainAt(p), `${label(p)} is rock`).toBe("rock");
      }
    }
  });

  it("has rock islands besides the start plateaus", () => {
    const islands = islandAreas().filter((area) => area >= MIN_ISLAND_AREA);
    expect(islands.length).toBeGreaterThanOrEqual(MIN_ISLANDS);
  });
});

describe("level-01 glint", () => {
  it("has unique field centres inside the map", () => {
    const centres = level.glintFields.map(label);
    expect(new Set(centres).size).toBe(centres.length);
    for (const field of level.glintFields) expect(inBounds(field)).toBe(true);
  });

  it("has a glint tile inside every field's radius", () => {
    for (const field of level.glintFields) {
      expect(fieldGlintTiles(field).length, `field ${label(field)}`).toBeGreaterThan(0);
    }
  });

  it("has at least two fields with glint within 60 tiles of the player start", () => {
    const fields = level.glintFields.filter((f) =>
      fieldGlintTiles(f).some((p) => distance(p, level.playerStart) <= MAX_NEARBY_DISTANCE),
    );
    expect(fields.length).toBeGreaterThanOrEqual(MIN_NEARBY_FIELDS);
  });

  it("has a field with glint within 20 tiles of the player start", () => {
    const near = level.glintFields.some((f) =>
      fieldGlintTiles(f).some((p) => distance(p, level.playerStart) <= NEAR_FIELD_DISTANCE),
    );
    expect(near).toBe(true);
  });

  it("keeps every glint tile inside some declared field", () => {
    const glintTiles = allPoints().filter((p) => terrainAt(p) === "glint");
    expect(glintTiles.length).toBeGreaterThan(0);
    for (const p of glintTiles) {
      expect(
        level.glintFields.some((f) => withinField(p, f)),
        `glint ${label(p)} is covered`,
      ).toBe(true);
    }
  });
});

describe("level-01 starting slabs", () => {
  it("covers a 10x10 patch of rock around each start", () => {
    for (const start of [level.playerStart, level.enemy.start]) {
      const covering = level.startingSlabs.find(
        (slab) =>
          start.x >= slab.x &&
          start.x < slab.x + slab.w &&
          start.y >= slab.y &&
          start.y < slab.y + slab.h,
      );
      expect(covering, `slab for start ${label(start)}`).toBeDefined();
      expect([covering?.w, covering?.h]).toEqual([START_SLAB_SIDE, START_SLAB_SIDE]);
    }
  });

  it("sits on rock only", () => {
    for (const slab of level.startingSlabs) {
      for (let y = slab.y; y < slab.y + slab.h; y++) {
        for (let x = slab.x; x < slab.x + slab.w; x++) {
          expect(terrainAt({ x, y }), `slab tile ${label({ x, y })}`).toBe("rock");
        }
      }
    }
  });
});

describe("level-01 starting structures", () => {
  const ids = (seat: "player" | "enemy"): string[] =>
    level.startingStructures[seat].map((entry) => entry.structure);

  it("gives each seat a power plant and a refinery", () => {
    expect(ids("player")).toEqual(["power", "refinery"]);
    expect(ids("enemy")).toEqual(["power", "refinery"]);
  });

  it("lays each seat out the same way around its yard", () => {
    const offsets = (seat: "player" | "enemy", yard: Point): Point[] =>
      level.startingStructures[seat].map(({ x, y }) => ({ x: x - yard.x, y: y - yard.y }));
    expect(offsets("enemy", level.enemy.start)).toEqual(offsets("player", level.playerStart));
  });
});

describe("level-01 enemy", () => {
  const houses = factions.map((f) => f.id);

  it("plays the house the player did not pick", () => {
    expect(level.enemy.faction).toBe("opposite");
    expect(houses).toHaveLength(2);
  });

  it.each(houses)("builds only structures house %s can build", (id) => {
    const order = enemyBuildOrder(level, id);
    expect(order.length).toBeGreaterThan(0);
    for (const structure of order) expect(house(id).structures).toContain(structure);
  });

  it("sets a wave grace of whole ticks", () => {
    const grace = level.enemy.waveGraceTicks;
    expect(grace).toBeDefined();
    expect(Number.isSafeInteger(grace)).toBe(true);
    expect(grace).toBeGreaterThan(0);
  });

  it("launches a partial wave before the next wave is due", () => {
    const { waves, waveGraceTicks } = level.enemy;
    const gaps = waves.slice(1).map((w, i) => w.tick - waves[i].tick);
    expect(waveGraceTicks).toBeLessThan(Math.min(...gaps));
  });

  it.each(houses)("sends house %s waves of units it can train, rising in time and size", (id) => {
    const waves = enemyWaves(level, id);
    expect(waves.length).toBeGreaterThanOrEqual(2);
    waves.forEach((wave, i) => {
      expect(wave.units.length).toBeGreaterThan(0);
      for (const unit of wave.units) expect(house(id).units).toContain(unit);
      if (i > 0) {
        expect(wave.tick).toBeGreaterThan(waves[i - 1].tick);
        expect(wave.units.length).toBeGreaterThanOrEqual(waves[i - 1].units.length);
      }
    });
  });

  it("keeps the same wave ticks for both houses", () => {
    const [first, second] = houses.map((id) => enemyWaves(level, id).map((w) => w.tick));
    expect(first).toEqual(second);
  });
});

describe("level-01 wyrms", () => {
  it("has one to three wyrms with a spawn for each", () => {
    expect(level.wyrms.count).toBeGreaterThanOrEqual(1);
    expect(level.wyrms.count).toBeLessThanOrEqual(3);
    expect(level.wyrms.spawn.length).toBeGreaterThanOrEqual(level.wyrms.count);
  });

  it("spawns wyrms on sand, away from both starts", () => {
    for (const spawn of level.wyrms.spawn) {
      expect(inBounds(spawn)).toBe(true);
      expect(terrainAt(spawn)).toBe("sand");
      for (const start of [level.playerStart, level.enemy.start]) {
        expect(distance(spawn, start), `spawn ${label(spawn)}`).toBeGreaterThanOrEqual(
          MIN_WYRM_DISTANCE,
        );
      }
    }
  });
});

describe("level-01 setup and text", () => {
  it("starts with supplies and states both conditions", () => {
    expect(level.startingSupplies).toBeGreaterThan(0);
    expect(level.winCondition).toBe("destroy-all-enemy-structures");
    expect(level.loseCondition).toBe("lose-all-player-structures");
  });

  it("carries the objective text the HUD shows", () => {
    expect(level.objective).toEqual({
      win: "Destroy all enemy structures",
      warnLast: "Keep one structure standing",
    });
  });

  it("references each level-01 story beat exactly once", () => {
    const beatIds = storyBeats.filter((b) => b.levelId === level.id).map((b) => b.id);
    expect(new Set(level.storyRefs)).toEqual(new Set(beatIds));
    expect(new Set(level.storyRefs).size).toBe(level.storyRefs.length);
  });

  it("contains no franchise terms in any text field", () => {
    const text = [
      level.id,
      level.name,
      level.winCondition,
      level.loseCondition,
      ...Object.values(level.objective),
    ];
    expect(findFranchiseTerms(text)).toEqual([]);
  });

  it("detects franchise terms in level names", () => {
    expect(findFranchiseTerms(["Arrakis Flats"])).toContain("arrakis");
  });
});
