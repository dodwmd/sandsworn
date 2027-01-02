import { describe, expect, it, vi } from "vitest";
import damageMultipliers from "../../src/data/damageMultipliers.json";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import { spawnEntity } from "../../src/sim/world";
import { createSimFromInit } from "../../src/worker/simFactory";
import {
  ALL_FACTIONS,
  extendedContent,
  NEW_FACTION,
  NEW_LEVEL,
  NEW_STRUCTURE,
  NEW_UNIT,
  NEW_UNIT_DAMAGE,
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
const INIT = { type: "init", level: NEW_LEVEL, factions: [NEW_FACTION, NEW_FACTION] } as const;

function newGame(seed: number): Sim {
  return createSimFromInit({ ...INIT, seed });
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

describe("a new level, house, structure and unit added by data only", () => {
  it("loads next to the bundled content", () => {
    expect([...data.levels.keys()]).toEqual(["level-01", NEW_LEVEL]);
    expect([...data.factions.keys()]).toEqual(ALL_FACTIONS);
    expect(data.structures.has(NEW_STRUCTURE)).toBe(true);
    expect(data.units.has(NEW_UNIT)).toBe(true);
  });

  it("gives the new level its own size, storm and wyrm count", () => {
    const level = data.levels.get(NEW_LEVEL);
    const first = data.levels.get("level-01");
    expect(level?.map).toMatchObject({ width: 32, height: 32 });
    expect(level?.storms).toHaveLength(1);
    expect(level?.wyrms.count).toBe(1);
    expect(level?.enemy.waves[0].tick).not.toBe(first?.enemy.waves[0].tick);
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

  it("fires the new unit's own weapon at the data damage", () => {
    const sim = newGame(42);
    const { store } = sim.world;
    const at = (x: number, y: number): { x: number; y: number } => ({
      x: fromInt(x),
      y: fromInt(y),
    });
    const target = defs.unit("infantry");
    spawnEntity(sim.world, {
      def: indexOfUnit(NEW_UNIT),
      kind: EntityKind.unit,
      owner: PLAYER,
      hp: 120,
      ...at(6, 29),
    });
    const victim = spawnEntity(sim.world, {
      def: target?.index ?? -1,
      kind: EntityKind.unit,
      owner: ENEMY,
      hp: target?.def.hp ?? 0,
      ...at(8, 29),
    });
    const before = store.hp[victim];
    expect(stepUntil(sim, () => store.hp[victim] !== before, 60)).toBe(true);
    const light = damageMultipliers["small-arms"].light / 1000;
    expect(before - store.hp[victim]).toBe(NEW_UNIT_DAMAGE * light);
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

  it("rejects a third house while a level still names the opposite house", () => {
    const message = loadProblems((raw) => {
      raw.levels[0] = {
        ...raw.levels[0],
        enemy: { ...(raw.levels[0].enemy as object), faction: "opposite" },
      };
    });
    expect(message).toContain("'opposite' needs exactly one other faction, found 2");
  });
});
