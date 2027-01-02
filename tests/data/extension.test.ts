import { describe, expect, it, vi } from "vitest";
import damageMultipliers from "../../src/data/damageMultipliers.json";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import { createSimFromInit } from "../../src/worker/simFactory";
import {
  ALL_FACTIONS,
  extendedContent,
  LATE_LEVEL,
  LATE_WAVE_TICK,
  NEW_FACTION,
  NEW_LEVEL,
  NEW_STRUCTURE,
  NEW_UNIT,
  NEW_UNIT_DAMAGE,
  WAVE_TICK,
  type RawContent,
} from "./extensionContent";

interface ContentModule {
  rawGameContent: unknown;
}

vi.mock("../../src/data/content", async (importOriginal) => {
  const bundled = await importOriginal<ContentModule>();
  const { extendedContent: extend } = await import("./extensionContent");
  return { rawGameContent: extend(bundled.rawGameContent) };
});

const bundled = await vi.importActual<ContentModule>("../../src/data/content");
const { rawGameContent } = await import("../../src/data/content");
const content = rawGameContent as RawContent;
const data = loadGameData(content);
const defs = createDefLookup(data);
const PLAYER = 0;
const ENEMY = 1;
const RUN_TICKS = 700;
const AI_TICKS = 1500;
const ATTACK_TICKS = 1000;
const FACTIONS = [NEW_FACTION, NEW_FACTION];
const STORM_TARGET = { x: 16, y: 16 };
const DIAGONAL = Math.SQRT1_2;
const TILES_PER_SPEED_UNIT = 1000;

function newGame(seed: number, level = NEW_LEVEL): Sim {
  return createSimFromInit({ type: "init", level, factions: FACTIONS, seed });
}

function entityIds(sim: Sim, owner: number, kind: number, def: number): number[] {
  const { store } = sim.world;
  return [...store.alive()].filter(
    (id) => store.owner[id] === owner && store.kind[id] === kind && store.def[id] === def,
  );
}

function indexOfStructure(id: string): number {
  return defs.structure(id)?.index ?? -1;
}

function indexOfUnit(id: string): number {
  return defs.unit(id)?.index ?? -1;
}

function stepUntil(sim: Sim, done: () => boolean, limit: number): boolean {
  for (let tick = 0; tick < limit && !done(); tick++) sim.step();
  return done();
}

function ownHall(sim: Sim, owner: number): number[] {
  return entityIds(sim, owner, EntityKind.structure, indexOfStructure(NEW_STRUCTURE));
}

function ownLancers(sim: Sim, owner: number): number[] {
  return entityIds(sim, owner, EntityKind.unit, indexOfUnit(NEW_UNIT));
}

function buildHall(sim: Sim): number {
  sim.submit({ type: "queueStructure", player: PLAYER, structureId: NEW_STRUCTURE }, PLAYER);
  const place = { type: "placeStructure", player: PLAYER, structureId: NEW_STRUCTURE, x: 5, y: 27 };
  const built = stepUntil(
    sim,
    () => {
      if (ownHall(sim, PLAYER).length === 0) sim.submit(place, PLAYER);
      return ownHall(sim, PLAYER).length > 0;
    },
    RUN_TICKS,
  );
  expect(built).toBe(true);
  return ownHall(sim, PLAYER)[0];
}

function trainLancer(sim: Sim): number {
  const hall = buildHall(sim);
  sim.submit({ type: "queueUnit", player: PLAYER, producerId: hall, unitId: NEW_UNIT }, PLAYER);
  expect(stepUntil(sim, () => ownLancers(sim, PLAYER).length > 0, RUN_TICKS)).toBe(true);
  return ownLancers(sim, PLAYER)[0];
}

function runPlayerScenario(seed: number): { hashes: string[]; sim: Sim } {
  const sim = newGame(seed);
  const hall = buildHall(sim);
  sim.submit({ type: "queueUnit", player: PLAYER, producerId: hall, unitId: NEW_UNIT }, PLAYER);
  const hashes: string[] = [];
  for (let tick = 0; tick < RUN_TICKS; tick++) {
    sim.step();
    if (tick % 50 === 0) hashes.push(hashWorld(sim.world));
  }
  return { hashes, sim };
}

function firstWaveLaunch(level: string): number {
  const sim = newGame(42, level);
  const launched = stepUntil(
    sim,
    () => sim.generatedLog.some((entry) => entry.command.type === "attackMove"),
    LATE_WAVE_TICK + RUN_TICKS,
  );
  expect(launched).toBe(true);
  return sim.world.tick;
}

function loadProblems(mutate: (raw: RawContent) => void): string {
  const raw = extendedContent(bundled.rawGameContent);
  mutate(raw);
  try {
    loadGameData(raw);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
}

describe("a new level, house, structure and unit added by JSON (level-01 pinned until #602)", () => {
  it("loads next to the bundled content", () => {
    expect([...data.levels.keys()]).toEqual(["level-01", NEW_LEVEL, LATE_LEVEL]);
    expect([...data.factions.keys()]).toEqual(ALL_FACTIONS);
    expect(data.structures.has(NEW_STRUCTURE)).toBe(true);
    expect(data.units.has(NEW_UNIT)).toBe(true);
  });

  it("spawns exactly the level's wyrm count, which differs from level-01", () => {
    const level = data.levels.get(NEW_LEVEL);
    const first = data.levels.get("level-01");
    const sim = newGame(42);
    const wyrms = entityIds(sim, -1, EntityKind.unit, indexOfUnit("sandwyrm"));
    expect(wyrms).toHaveLength(level?.wyrms.count ?? -1);
    expect(level?.wyrms.count).not.toBe(first?.wyrms.count);
  });

  it("starts the level's storm at its own tick and not before", () => {
    const storm = data.levels.get(NEW_LEVEL)?.storms[0];
    const sim = newGame(42);
    const harvesters = entityIds(sim, PLAYER, EntityKind.unit, indexOfUnit("harvester"));
    sim.submit({ type: "move", unitIds: harvesters, ...STORM_TARGET }, PLAYER);
    const { store } = sim.world;
    const lossTicks: number[] = [];
    for (let tick = 0; tick < RUN_TICKS; tick++) {
      const before = harvesters.map((id) => store.hp[id]);
      sim.step();
      if (harvesters.some((id, i) => store.hp[id] < before[i])) lossTicks.push(tick);
    }
    const start = storm?.startTick ?? Infinity;
    const end = start + (storm?.durationTicks ?? 0);
    expect(lossTicks.length).toBeGreaterThan(0);
    const frontTravel = Math.floor(
      ((STORM_TARGET.x + STORM_TARGET.y) * DIAGONAL * TILES_PER_SPEED_UNIT) / (storm?.speed ?? 1),
    );
    expect(Math.min(...lossTicks)).toBeGreaterThanOrEqual(start + frontTravel);
    expect(Math.max(...lossTicks)).toBeLessThan(end);
  });

  it("launches the late-wave level's wave after its own tick and after the early level's", () => {
    const early = firstWaveLaunch(NEW_LEVEL);
    const late = firstWaveLaunch(LATE_LEVEL);
    expect(early).toBeGreaterThanOrEqual(WAVE_TICK);
    expect(late).toBeGreaterThanOrEqual(LATE_WAVE_TICK);
    expect(early).toBeLessThan(LATE_WAVE_TICK);
  });

  it("lets the player place the new structure and train the new unit", () => {
    const { sim } = runPlayerScenario(42);
    expect(ownHall(sim, PLAYER)).toHaveLength(1);
    expect(ownLancers(sim, PLAYER).length).toBeGreaterThan(0);
  });

  it("lets the enemy AI build the new structure and train the new unit", () => {
    const sim = newGame(42);
    const built = stepUntil(sim, () => ownLancers(sim, ENEMY).length > 0, AI_TICKS);
    expect(built).toBe(true);
    expect(ownHall(sim, ENEMY).length).toBeGreaterThan(0);
  });

  it("fires the trained unit's own weapon at the data damage, by the target's armour", () => {
    const sim = newGame(42, LATE_LEVEL);
    const lancer = trainLancer(sim);
    // the lancer crosses the level-03 storm band on its way, so it must survive its damage
    const { store } = sim.world;
    const enemyStructures = [...store.alive()].filter(
      (id) => store.owner[id] === ENEMY && store.kind[id] === EntityKind.structure,
    );
    const before = new Map(enemyStructures.map((id) => [id, store.hp[id]]));
    const hit = (): number | undefined =>
      enemyStructures.find((id) => store.hp[id] < (before.get(id) ?? 0));
    sim.submit({ type: "attackMove", unitIds: [lancer], x: 22, y: 6 }, PLAYER);
    expect(stepUntil(sim, () => hit() !== undefined, ATTACK_TICKS)).toBe(true);
    const victim = hit() ?? -1;
    const victimDef = defs.structureAt(store.def[victim]);
    expect(victimDef?.armour).not.toBe(defs.unit(NEW_UNIT)?.def.armour);
    const multiplier = damageMultipliers["small-arms"][victimDef?.armour ?? "light"];
    const dealt = (before.get(victim) ?? 0) - store.hp[victim];
    expect(dealt).toBe(Math.floor((NEW_UNIT_DAMAGE * multiplier) / 1000));
  });

  it("repeats the same hashes for the same seed and differs for another", () => {
    const first = runPlayerScenario(42).hashes;
    expect(runPlayerScenario(42).hashes).toEqual(first);
    expect(runPlayerScenario(7).hashes).not.toEqual(first);
  });
});

describe("cross-checks on extended content", () => {
  it("reports a level that is missing a story beat for the new house", () => {
    const message = loadProblems((raw) => {
      raw.story = raw.story.filter((b) => b.id !== `${NEW_LEVEL}-${NEW_FACTION}-briefing`);
    });
    expect(message).toContain(
      `story: level '${NEW_LEVEL}' faction '${NEW_FACTION}' is missing a briefing`,
    );
  });

  it("reports a house that lists an unknown structure id", () => {
    const message = loadProblems((raw) => {
      raw.factions[2] = { ...raw.factions[2], structures: ["yard", "power", "ghost-hall"] };
    });
    expect(message).toContain("ghost-hall");
  });

  it("reports a build order that names an unknown structure", () => {
    const message = loadProblems((raw) => {
      const level = raw.levels[1];
      raw.levels[1] = {
        ...level,
        enemy: { ...(level.enemy as object), buildOrder: ["ghost-hall"] },
      };
    });
    expect(message).toContain("ghost-hall");
  });

  it("rejects a third house while a level still names the opposite house (#602 pins this defect)", () => {
    const message = loadProblems((raw) => {
      raw.levels[0] = {
        ...raw.levels[0],
        enemy: { ...(raw.levels[0].enemy as object), faction: "opposite" },
      };
    });
    expect(message).toContain("'opposite' needs exactly one other faction, found 2");
  });
});
