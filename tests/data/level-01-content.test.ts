import { describe, expect, it } from "vitest";
import { enemyBuildOrder } from "../../src/data/enemyPlan";
import { LevelDefSchema, type LevelDef, type StormDef } from "../../src/data/schema";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { exposure, type Shelter } from "../../src/sim/storm";
import { stormScheduleOf } from "../../src/sim/stormSchedule";
import levelData from "../../src/data/levels/level-01.json";
import structureData from "../../src/data/structures.json";
import unitData from "../../src/data/units.json";

interface Point {
  x: number;
  y: number;
}

const level: LevelDef = LevelDefSchema.parse(levelData);
if (!("tiles" in level.map)) throw new Error("level-01 must use explicit tiles");
const { width, height, tiles } = level.map;

const structureCost = new Map(structureData.map((s) => [s.id, s.cost]));
const structureRequires = new Map(structureData.map((s) => [s.id, s.requires]));
type UnitRow = (typeof unitData)[number];

function unitById(id: string): UnitRow {
  const found = unitData.find((u) => u.id === id);
  if (found === undefined) throw new Error(`unit ${id} missing`);
  return found;
}

const harvester = unitById("harvester");
const infantry = unitById("infantry");
const sandwyrm = unitById("sandwyrm");
if (sandwyrm.wyrm === undefined) throw new Error("sandwyrm has no wyrm block");
const wyrm = sandwyrm.wyrm;

const MIN_WARNING_LEAD_TICKS = TICKS_PER_SECOND;
const MIN_STORMS = 3;
const MAX_STORMS = 5;
const MIN_FIRST_WARNING_TICK = 3600;
const MIN_WARN_TICKS = 400;
const MIN_STORM_WIDTH = 8;
const MAX_WYRM_TO_FIELD = 25;
const MAX_FIELD_TO_ROCK = 25;
const MAX_FIRST_HARVEST_DISTANCE = 20;
const NO_SHELTER: Shelter = { isRock: () => false, isNearStructure: () => false };
const YARD_SIZE = 3;
const THOUSANDTH = 1000;
const NEIGHBOURS = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ dx, dy })));

function terrainAt({ x, y }: Point): string {
  return tiles[y * width + x];
}

function inBounds({ x, y }: Point): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function allPoints(): Point[] {
  return tiles.map((_, i) => ({ x: i % width, y: Math.floor(i / width) }));
}

function costOf(ids: string[]): number {
  return ids.reduce((sum, id) => sum + (structureCost.get(id) ?? Infinity), 0);
}

function requirementChain(id: string): string[] {
  const direct = (structureRequires.get(id) ?? []).filter((need) => need !== "yard");
  return [...new Set([...direct.flatMap(requirementChain), ...direct])];
}

function harvesterProducer(): string {
  return harvester.producedBy[0];
}

function openingCost(): number {
  const producer = harvesterProducer();
  return costOf([...requirementChain(producer), producer]) + harvester.cost;
}

function affordablePrefix(order: string[], supplies: number): string[] {
  const prefix: string[] = [];
  let left = supplies;
  let harvesterQueued = false;
  for (const id of order) {
    left -= costOf([id]);
    if (id === harvesterProducer() && !harvesterQueued) {
      left -= harvester.cost;
      harvesterQueued = true;
    }
    if (left < 0) break;
    prefix.push(id);
  }
  return prefix;
}

function firstHitTick(storm: StormDef, cell: Point): number | undefined {
  const schedule = stormScheduleOf(storm, { width, height });
  for (let tick = storm.startTick; tick < storm.startTick + storm.durationTicks; tick++) {
    if (exposure(schedule, tick, cell, NO_SHELTER) > 0) return tick;
  }
  return undefined;
}

function yardCentre(start: Point): Point {
  return { x: start.x + 1, y: start.y + 1 };
}

function mapCorners(): Point[] {
  const [lastX, lastY] = [width - 1, height - 1];
  return [
    { x: 0, y: 0 },
    { x: lastX, y: 0 },
    { x: 0, y: lastY },
    { x: lastX, y: lastY },
  ];
}

function rockRegionOf(start: Point): Set<number> {
  const seen = new Set<number>([start.y * width + start.x]);
  const queue = [start];
  for (const cur of queue) {
    for (const { dx, dy } of NEIGHBOURS) {
      const next = { x: cur.x + dx, y: cur.y + dy };
      const key = next.y * width + next.x;
      if (inBounds(next) && !seen.has(key) && terrainAt(next) === "rock") {
        seen.add(key);
        queue.push(next);
      }
    }
  }
  return seen;
}

function sandReachFromPlateau(start: Point): Set<number> {
  const plateau = rockRegionOf(start);
  const seen = new Set<number>();
  const queue: Point[] = [];
  const visit = (p: Point): void => {
    const key = p.y * width + p.x;
    if (!inBounds(p) || seen.has(key) || terrainAt(p) === "rock") return;
    seen.add(key);
    queue.push(p);
  };
  const visitAround = (at: Point): void => {
    for (const { dx, dy } of NEIGHBOURS) visit({ x: at.x + dx, y: at.y + dy });
  };
  for (const key of plateau) visitAround({ x: key % width, y: Math.floor(key / width) });
  for (const cur of queue) visitAround(cur);
  return seen;
}

describe("level-01 wyrm warning window", () => {
  it("gives up to one second of warning on a straight hunt from the edge of hunt range", () => {
    const leadTicks = Math.floor(
      (level.wyrms.params.warningRange - wyrm.devourRange) / wyrm.huntSpeed,
    );
    expect(leadTicks).toBeGreaterThanOrEqual(MIN_WARNING_LEAD_TICKS);
  });

  it("does not ask for a warning range the wyrm can never hunt from", () => {
    expect(level.wyrms.params.warningRange).toBeLessThanOrEqual(wyrm.huntRange);
  });

  it("warns 20 tiles ahead of a hunting wyrm", () => {
    expect(level.wyrms.params).toEqual({ warningRange: 20000 });
  });

  it("spawns every wyrm within reach of a glint field, so harvesting is risky", () => {
    for (const spawn of level.wyrms.spawn) {
      const nearest = Math.min(...level.glintFields.map((f) => distance(spawn, f)));
      expect(nearest, `spawn (${String(spawn.x)},${String(spawn.y)})`).toBeLessThanOrEqual(
        MAX_WYRM_TO_FIELD,
      );
    }
  });
});

describe("level-01 first harvest", () => {
  it("has a glint tile within 20 tiles of the yard over open sand", () => {
    const reach = sandReachFromPlateau(level.playerStart);
    const near = allPoints().filter(
      (p) =>
        terrainAt(p) === "glint" &&
        reach.has(p.y * width + p.x) &&
        distance(p, level.playerStart) <= MAX_FIRST_HARVEST_DISTANCE,
    );
    expect(near.length).toBeGreaterThan(0);
  });

  it("puts rock shelter within reach of every glint field", () => {
    const rocks = allPoints().filter((p) => terrainAt(p) === "rock");
    for (const field of level.glintFields) {
      const nearest = Math.min(...rocks.map((r) => distance(r, field)));
      expect(nearest, `field (${String(field.x)},${String(field.y)})`).toBeLessThanOrEqual(
        MAX_FIELD_TO_ROCK,
      );
    }
  });
});

describe("level-01 storm schedule", () => {
  const { storms } = level;

  it("has a handful of storms", () => {
    expect(storms.length).toBeGreaterThanOrEqual(MIN_STORMS);
    expect(storms.length).toBeLessThanOrEqual(MAX_STORMS);
  });

  it("gives the player time to build before the first warning", () => {
    expect(storms[0].startTick - storms[0].warnTicks).toBeGreaterThanOrEqual(
      MIN_FIRST_WARNING_TICK,
    );
  });

  it("warns at least 20 seconds ahead of every storm", () => {
    for (const storm of storms) expect(storm.warnTicks).toBeGreaterThanOrEqual(MIN_WARN_TICKS);
  });

  it("sends fronts wide enough to catch a harvester crossing them", () => {
    for (const storm of storms) expect(storm.width).toBeGreaterThanOrEqual(MIN_STORM_WIDTH);
  });

  it("finishes each storm before the next one is announced", () => {
    storms.slice(1).forEach((next, i) => {
      const previous = storms[i];
      expect(next.startTick - next.warnTicks).toBeGreaterThan(
        previous.startTick + previous.durationTicks,
      );
    });
  });

  it("sweeps the whole map: every corner is crossed while the storm is active", () => {
    for (const storm of storms) {
      for (const corner of mapCorners()) {
        expect(firstHitTick(storm, corner), `dir ${String(storm.dir)}`).toBeDefined();
      }
    }
  });

  it("crosses both yards in every storm", () => {
    for (const storm of storms) {
      for (const start of [level.playerStart, level.enemy.start]) {
        expect(firstHitTick(storm, yardCentre(start))).toBeDefined();
      }
    }
  });

  it("travels in the pinned headings: east, south, north-west, west", () => {
    expect(storms.map((s) => s.dir)).toEqual([0, 90, 225, 180]);
  });

  it("reaches the enemy yard before the player yard when travelling south", () => {
    const south = storms.find((s) => s.dir === 90);
    if (south === undefined) throw new Error("no south storm");
    const enemy = firstHitTick(south, yardCentre(level.enemy.start));
    const player = firstHitTick(south, yardCentre(level.playerStart));
    expect(enemy).toBeLessThan(player ?? 0);
  });

  it("reaches the player yard before the enemy yard when travelling east", () => {
    const east = storms.find((s) => s.dir === 0);
    if (east === undefined) throw new Error("no east storm");
    const enemy = firstHitTick(east, yardCentre(level.enemy.start));
    const player = firstHitTick(east, yardCentre(level.playerStart));
    expect(player).toBeLessThan(enemy ?? 0);
  });

  it("kills infantry caught in the open by every storm after the first", () => {
    for (const storm of storms.slice(1)) {
      const exposedTicks = Math.ceil((storm.width * THOUSANDTH) / storm.speed);
      expect(storm.damage * exposedTicks).toBeGreaterThanOrEqual(infantry.hp);
    }
  });

  it("hurts a harvester in the open without killing it", () => {
    for (const storm of storms) {
      const exposedTicks = Math.ceil((storm.width * THOUSANDTH) / storm.speed);
      expect(storm.damage).toBeGreaterThan(0);
      expect(storm.damage * exposedTicks).toBeLessThan(harvester.hp);
    }
  });
});

describe("level-01 supplies and build orders", () => {
  const houses = Object.keys(
    Array.isArray(level.enemy.buildOrder) ? {} : level.enemy.buildOrder,
  ).sort((a, b) => a.localeCompare(b));

  it("pays for the factory chain and a harvester at the start", () => {
    expect(openingCost()).toBe(1450);
    expect(level.startingSupplies).toBeGreaterThanOrEqual(openingCost());
  });

  it.each(houses)("lets house %s build only structures whose requirements come first", (id) => {
    const built = new Set(["yard"]);
    for (const structure of enemyBuildOrder(level, id)) {
      for (const need of structureRequires.get(structure) ?? ["missing"]) {
        expect(built.has(need), `${structure} needs ${need}`).toBe(true);
      }
      built.add(structure);
    }
  });

  it.each(houses)(
    "lets house %s afford its first six structures plus the harvester the AI queues with its factory",
    (id) => {
      const order = enemyBuildOrder(level, id);
      expect(affordablePrefix(order, level.startingSupplies).length).toBeGreaterThanOrEqual(
        Math.min(order.length, 6),
      );
    },
  );

  it("keeps both yards three tiles wide on a slab", () => {
    for (const start of [level.playerStart, level.enemy.start]) {
      const covers = level.startingSlabs.some(
        (s) =>
          start.x >= s.x &&
          start.y >= s.y &&
          start.x + YARD_SIZE <= s.x + s.w &&
          start.y + YARD_SIZE <= s.y + s.h,
      );
      expect(covers).toBe(true);
    }
  });
});
