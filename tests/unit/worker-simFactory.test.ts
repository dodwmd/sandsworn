import { afterEach, describe, expect, it, vi } from "vitest";
import type { LevelDef } from "../../src/data/schema";
import type * as LoaderModule from "../../src/data/loader";
import units from "../../src/data/units.json";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { ONE } from "../../src/sim/fixed";
import { Rng } from "../../src/sim/rng";
import { spawnEntity } from "../../src/sim/world";
import { SimHost } from "../../src/worker/host";
import type { Sim } from "../../src/sim/tick";
import { warningsForAssetAt, withWarningRange } from "./support/warningScenario";
import { defIndexOf } from "./support/defIndex";
import { requireLevel, withoutWyrms } from "./support/shippedData";
import { recordingPort } from "./support/workerFixtures";
import { createSimFromInit, createSimFromLevel } from "../../src/worker/simFactory";

const MERIDIAN_UNIT_SPEED = 850;

function shippedLevel(): LevelDef {
  return requireLevel(loadGameData(rawGameContent), "level-01");
}

describe("createSimFromInit", () => {
  it("builds a world sized from the level with one player per faction", () => {
    const sim = createSimFromInit({
      type: "init",
      level: "level-01",
      factions: ["meridian", "tessarine"],
      seed: 5,
    });
    expect(sim.world.grid.width).toBe(96);
    expect(sim.world.grid.height).toBe(96);
    expect(sim.world.players.map((p) => [p.id, p.factionId, p.isAI])).toEqual([
      [0, "meridian", false],
      [1, "tessarine", true],
    ]);
    expect(sim.world.players[0]?.supplies).toBe(2000);
  });

  it("builds a sim whose units move at their data speed scaled by the house modifier", () => {
    const sim = createSimFromInit({
      type: "init",
      level: "level-01",
      factions: ["meridian", "tessarine"],
      seed: 5,
    });
    const id = spawnEntity(sim.world, {
      def: defIndexOf(loadGameData(rawGameContent), units[0].id),
      kind: 1,
      owner: 0,
      x: 0,
      y: 0,
      hp: 1,
    });
    sim.submit({ type: "move", unitIds: [id], x: 5, y: 0 }, 0);
    sim.step();
    const dataSpeed = Math.floor((60 * ONE) / 1000);
    expect(sim.world.store.x[id]).toBe(Math.floor((dataSpeed * MERIDIAN_UNIT_SPEED) / 1000));
  });

  it("spawns both yards, then the starting units, then the level's wyrms", () => {
    const sim = createSimFromInit({
      type: "init",
      level: "level-01",
      factions: ["meridian", "tessarine"],
      seed: 5,
    });
    const snap = sim.snapshot();
    expect(Array.from(snap.alive)).toEqual(Array(20).fill(1));
    const owners: number[] = [0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, -1, -1];
    expect(Array.from(snap.owner)).toEqual(owners);
    expect(Array.from(snap.x).slice(0, 2)).toEqual([14 * ONE, 82 * ONE]);
    expect(Array.from(snap.y).slice(0, 2)).toEqual([80 * ONE, 14 * ONE]);
  });

  it("rejects an unknown level", () => {
    expect(() =>
      createSimFromInit({ type: "init", level: "nope", factions: ["a"], seed: 1 }),
    ).toThrow("unknown level 'nope'");
  });

  it("copies the level tiles into the grid", () => {
    const level = {
      ...withoutWyrms(shippedLevel()),
      id: "tiny",
      startingSupplies: 0,
      startingSlabs: [],
      startingUnits: { player: [], enemy: [] },
      startingStructures: { player: [], enemy: [] },
      map: { width: 2, height: 1, tiles: ["sand", "rock"] },
    } satisfies LevelDef;
    const sim = createSimFromLevel({ type: "init", level: "tiny", factions: [], seed: 1 }, level);
    expect([sim.world.grid.terrain(0, 0), sim.world.grid.terrain(1, 0)]).toEqual(["sand", "rock"]);
  });

  it("rejects a generated map until a generator exists", () => {
    const generated = {
      id: "gen",
      startingSupplies: 0,
      map: { width: 4, height: 4, generator: "dunes", seed: 1 },
    } as LevelDef;
    expect(() =>
      createSimFromLevel({ type: "init", level: "gen", factions: ["a"], seed: 1 }, generated),
    ).toThrow("level 'gen' uses a generated map");
  });
});

describe("createSimFromLevel warning range", () => {
  const sand = {
    width: 32,
    height: 32,
    tiles: Array.from({ length: 1024 }, (_, i) =>
      i % 32 < 6 && i < 6 * 32 ? ("rock" as const) : ("sand" as const),
    ),
  };
  const init = { type: "init", level: "level-01", factions: ["meridian"], seed: 1 } as const;
  const build = (thousandths: number): Sim =>
    createSimFromLevel(init, {
      ...withWarningRange(withoutWyrms(shippedLevel()), thousandths),
      playerStart: { x: 0, y: 0 },
      startingSlabs: [{ x: 0, y: 0, w: 6, h: 6 }],
      startingStructures: { player: [], enemy: [] },
      map: sand,
    });

  it.each([
    ["warns when the asset is inside the level's range", 12_000, 1],
    ["stays silent when the level's range is smaller", 1000, 0],
  ])("%s", (_label, range, expected) => {
    expect(warningsForAssetAt(build(range), 9)).toBe(expected);
  });
});

describe("createSimFromInit data checks", () => {
  it("seeds the world rng from init.seed", () => {
    const level = withoutWyrms(shippedLevel());
    const make = (seed: number): number =>
      createSimFromLevel({ type: "init", level: level.id, factions: ["meridian"], seed }, level)
        .world.rngState;
    expect(make(5)).toBe(new Rng(5).state);
    expect(make(5)).not.toBe(make(0));
  });

  it("seeds the level-01 wyrm picks from init.seed through createSimFromInit", () => {
    const init = (seed: number) =>
      ({ type: "init", level: "level-01", factions: ["meridian"], seed }) as const;
    const fromInit = createSimFromInit(init(5)).world.rngState;
    expect(fromInit).toBe(createSimFromLevel(init(5), shippedLevel()).world.rngState);
    expect(fromInit).not.toBe(new Rng(5).state);
    expect(fromInit).not.toBe(createSimFromInit(init(6)).world.rngState);
  });

  it("rejects a faction that the game data does not define", () => {
    expect(() =>
      createSimFromInit({
        type: "init",
        level: "level-01",
        factions: ["meridian", "ghosts"],
        seed: 1,
      }),
    ).toThrow("unknown faction 'ghosts'");
  });
});

describe("lazy level parsing", () => {
  afterEach(() => {
    vi.doUnmock("../../src/data/levels/level-01.json");
    vi.resetModules();
  });

  it("parses the game data once for many inits", async () => {
    vi.resetModules();
    const parse = vi.fn();
    vi.doMock("../../src/data/loader", async (importOriginal) => {
      const actual = await importOriginal<typeof LoaderModule>();
      return {
        loadGameData: (raw: unknown) => {
          parse();
          return actual.loadGameData(raw);
        },
      };
    });
    const factory = await import("../../src/worker/simFactory");
    const init = { type: "init", level: "level-01", factions: ["meridian"], seed: 1 } as const;
    factory.createSimFromInit(init);
    factory.createSimFromInit(init);
    vi.doUnmock("../../src/data/loader");
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("imports cleanly with a bad level and reports the problem on init", async () => {
    vi.resetModules();
    vi.doMock("../../src/data/levels/level-01.json", () => ({ default: { id: "level-01" } }));
    const factory = await import("../../src/worker/simFactory");
    expect(() =>
      factory.createSimFromInit({
        type: "init",
        level: "level-01",
        factions: ["meridian"],
        seed: 1,
      }),
    ).toThrow(/Invalid game data/);
  });

  it("surfaces a bad level as an error message through the host", async () => {
    vi.resetModules();
    vi.doMock("../../src/data/levels/level-01.json", () => ({ default: { id: "level-01" } }));
    const factory = await import("../../src/worker/simFactory");
    const port = recordingPort();
    new SimHost(port, factory.createSimFromInit).handle({
      type: "init",
      level: "level-01",
      factions: ["meridian"],
      seed: 1,
    });
    expect(port.posted.map((p) => p.message.type)).toEqual(["error"]);
    expect(JSON.stringify(port.posted[0].message)).toContain("init failed: Invalid game data");
  });
});
