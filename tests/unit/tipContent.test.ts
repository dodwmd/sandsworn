import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { applyGlintChanges, createGlintLedger, type GlintLedger } from "../../src/game/glintLedger";
import type { LevelTerrain } from "../../src/game/levelTerrain";
import type { HudQueueEntry, SnapshotMessage } from "../../src/game/protocol";
import { tipFor, type HoverTarget, type TipSources } from "../../src/game/tipContent";
import { createStructureDefLookup } from "../../src/game/structureDefLookup";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { EntityKind } from "../../src/sim/defs";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import type { FactionDef } from "../../src/data/schema";
import { defIndexOf } from "./support/defIndex";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const faction = (id: string): FactionDef => {
  const found = data.factions.get(id);
  if (!found) throw new Error(`no faction ${id}`);
  return found;
};
const FACTIONS = [faction("meridian"), faction("tessarine")];
const WIDTH = 5;
const HEIGHT = 2;
const SAND = 0;
const ROCK = 1;
const GLINT = 2;
const OWN = 0;
const ENEMY = 1;
const NEUTRAL_WIRE = 255;
const HARVESTER = defIndexOf(data, "harvester");
const TANK = defIndexOf(data, "medium-tank");
const WYRM = defIndexOf(data, "sandwyrm");
const REFINERY = defIndexOf(data, "refinery");
const POWER = defIndexOf(data, "power");
const BARRACKS = defIndexOf(data, "barracks");
const YARD = defIndexOf(data, "yard");
const FULL = new Int32Array(WIDTH * HEIGHT).fill(100);

function level(): LevelTerrain {
  return {
    width: WIDTH,
    height: HEIGHT,
    terrain: Uint8Array.of(SAND, ROCK, GLINT, GLINT, GLINT, SAND, SAND, SAND, SAND, SAND),
    slab: Uint8Array.of(0, 0, 0, 0, 0, 0, 1, 0, 0, 0),
  };
}

interface Setup {
  readonly rows?: readonly Row[];
  readonly vis?: readonly number[];
  readonly queue?: readonly HudQueueEntry[];
  readonly amounts?: Record<number, number>;
}

function sources(setup: Setup = {}): TipSources {
  const ground = level();
  const ledger: GlintLedger = createGlintLedger(ground, FULL);
  const reported = Object.entries(setup.amounts ?? {}).flatMap(([tile, amount]) => [
    Number(tile),
    amount,
  ]);
  applyGlintChanges(ledger, ground, Int32Array.from(reported));
  const base = snapshotOfRows(1, setup.rows ?? []);
  const snapshot: SnapshotMessage = {
    ...base,
    vis: Uint8Array.from(setup.vis ?? new Array<number>(WIDTH * HEIGHT).fill(VISIBLE)),
    hud: { ...base.hud, queue: setup.queue ?? [] },
  };
  return {
    snapshot,
    level: ground,
    glint: ledger,
    unitDefOf: createUnitDefLookup(data),
    structureDefOf: createStructureDefLookup(data),
    factionOf: (owner) => FACTIONS[owner],
  };
}

const unit = (def: number, owner: number, extra: Partial<Row> = {}): Row => ({
  id: 7,
  x: 1.5,
  y: 0.5,
  owner,
  def,
  kind: EntityKind.unit,
  ...extra,
});
const structure = (def: number, owner: number, extra: Partial<Row> = {}): Row => ({
  id: 9,
  x: 3,
  y: 0,
  owner,
  def,
  kind: EntityKind.structure,
  ...extra,
});
const ground = (x: number, y: number): HoverTarget => ({ kind: "cell", x, y });
const entity = (id: number): HoverTarget => ({ kind: "entity", id });

describe("glint tiles", () => {
  it("says how much glint is on that one tile", () => {
    const source = sources({ amounts: { 2: 37, 3: 5 } });
    expect(tipFor(ground(2, 0), source)).toEqual(["Glint: 37"]);
    expect(tipFor(ground(3, 0), source)).toEqual(["Glint: 5"]);
  });

  it("marks the amount of a tile that is explored but not in sight as last seen", () => {
    const vis = new Array<number>(WIDTH * HEIGHT).fill(VISIBLE);
    vis[2] = EXPLORED;
    expect(tipFor(ground(2, 0), sources({ amounts: { 2: 37 }, vis }))).toEqual([
      "Glint: 37",
      "Last seen",
    ]);
  });

  it("shows nothing about a tile the player has never seen", () => {
    const vis = new Array<number>(WIDTH * HEIGHT).fill(VISIBLE);
    vis[2] = HIDDEN;
    expect(tipFor(ground(2, 0), sources({ amounts: { 2: 37 }, vis }))).toBeUndefined();
    expect(tipFor(ground(0, 0), sources({ vis: vis.fill(HIDDEN) }))).toBeUndefined();
  });

  it("calls a tile with no glint left sand, since the picture is sand too", () => {
    expect(tipFor(ground(2, 0), sources({ amounts: { 2: 0 } }))).toEqual(["Sand"]);
  });
});

describe("terrain", () => {
  it("names sand, rock and slab", () => {
    expect(tipFor(ground(0, 0), sources())).toEqual(["Sand"]);
    expect(tipFor(ground(1, 0), sources())).toEqual(["Rock"]);
    expect(tipFor(ground(1, 1), sources())).toEqual(["Slab"]);
  });

  it("names a slab laid over glint as a slab", () => {
    const base = sources();
    const slab = Uint8Array.of(0, 0, 1, 0, 0, 0, 0, 0, 0, 0);
    const source = { ...base, level: { ...base.level, slab } };
    expect(tipFor(ground(2, 0), source)).toEqual(["Slab"]);
  });

  it("still names terrain when the sim sends no fog grid at all", () => {
    const source = { ...sources(), snapshot: { ...sources().snapshot, vis: new Uint8Array(0) } };
    expect(tipFor(ground(0, 0), source)).toEqual(["Sand"]);
  });

  it("shows nothing for a cell outside the map", () => {
    expect(tipFor(ground(WIDTH, 0), sources())).toBeUndefined();
    expect(tipFor(ground(0, -1), sources())).toBeUndefined();
  });
});

describe("units without a faction", () => {
  it("still names the unit", () => {
    const source = { ...sources({ rows: [unit(TANK, OWN)] }), factionOf: () => undefined };
    expect(tipFor(entity(7), source)).toEqual(["Medium Tank"]);
  });
});

describe("units", () => {
  it("gives an own unit its name, health, order and cargo", () => {
    const rows = [unit(HARVESTER, OWN, { hp: 90, state: HarvestState.Mining, cargo: 40 })];
    const lines = tipFor(entity(7), sources({ rows }));
    expect(lines).toEqual([
      "Glint Harvester",
      "Yours",
      expect.stringMatching(/^Health 90 \/ \d+$/),
      expect.stringMatching(/^Cargo 40 \/ \d+$/),
      "Order: Mining glint",
    ]);
  });

  it("gives an own fighter an order without cargo", () => {
    const rows = [unit(TANK, OWN, { hp: 10, order: Order.Move })];
    const lines = tipFor(entity(7), sources({ rows })) ?? [];
    expect(lines[0]).toBe("Medium Tank");
    expect(lines).toContain("Order: Moving");
    expect(lines.some((line) => line.startsWith("Cargo"))).toBe(false);
  });

  it("gives an enemy unit only name, side and health, never an order or cargo", () => {
    const rows = [
      unit(HARVESTER, ENEMY, { hp: 50, state: HarvestState.Mining, cargo: 40, order: Order.Move }),
    ];
    const lines = tipFor(entity(7), sources({ rows })) ?? [];
    expect(lines).toEqual([
      "Glint Harvester",
      "Enemy",
      expect.stringMatching(/^Health 50 \/ \d+$/),
    ]);
  });

  it("gives a wyrm its name and health only", () => {
    const rows = [unit(WYRM, NEUTRAL_WIRE, { hp: 2900, order: Order.Move })];
    expect(tipFor(entity(7), sources({ rows }))).toEqual(["Sandwyrm", "Health 2900"]);
  });

  it("shows nothing for an entity that is not in the snapshot", () => {
    expect(tipFor(entity(99), sources({ rows: [unit(TANK, ENEMY)] }))).toBeUndefined();
  });
});

describe("structures", () => {
  it("lists no power line for a structure that neither makes nor uses power", () => {
    const lines = tipFor(entity(9), sources({ rows: [structure(YARD, OWN)] }));
    expect(lines?.some((line) => line.startsWith("Power"))).toBe(false);
  });

  it("gives an own refinery its name, side, health and power", () => {
    const lines = tipFor(entity(9), sources({ rows: [structure(REFINERY, OWN, { hp: 600 })] }));
    expect(lines).toEqual([
      "Refinery",
      "Yours",
      "Health 600 / 1200",
      expect.stringMatching(/^Power -\d+$/),
    ]);
  });

  it("gives a power plant its output", () => {
    const lines = tipFor(entity(9), sources({ rows: [structure(POWER, OWN, { hp: 800 })] }));
    expect(lines).toContain("Power +100");
  });

  it("counts the own queue of a producer", () => {
    const queue: HudQueueEntry[] = [
      { id: 1, producer: 9, kind: "unit", def: TANK, progress: 0.5, ready: false },
      { id: 2, producer: 9, kind: "unit", def: TANK, progress: 0, ready: false },
      { id: 3, producer: 4, kind: "unit", def: TANK, progress: 0, ready: false },
    ];
    const lines = tipFor(entity(9), sources({ rows: [structure(BARRACKS, OWN)], queue }));
    expect(lines).toContain("Queue: 2");
  });

  it("gives an enemy structure name, side and health but no queue", () => {
    const queue: HudQueueEntry[] = [
      { id: 1, producer: 9, kind: "unit", def: TANK, progress: 0.5, ready: false },
    ];
    const lines = tipFor(
      entity(9),
      sources({ rows: [structure(BARRACKS, ENEMY, { hp: 400 })], queue }),
    );
    expect(lines).toEqual([
      "Barracks",
      "Enemy",
      "Health 400 / 1000",
      expect.stringMatching(/^Power -\d+$/),
    ]);
  });
});
