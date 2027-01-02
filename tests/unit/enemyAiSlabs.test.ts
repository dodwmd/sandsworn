import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import { planSlabs } from "../../src/ai/slabs";
import { EMPTY_AI_MEMORY, type AiSnapshot, type EnemyConfig } from "../../src/ai/types";
import { built, config as baseConfig, snapshot } from "./support/aiFixtures";
import {
  economy,
  harvester,
  NO_PROBE_YET,
  PROBE_TICK,
  restrained,
} from "./support/restraintFixtures";

const FACTORY_COST = 400;
const SLAB_COST = 20;
const SITE = { x: 80, y: 21 };
const OTHER_SITE = { x: 70, y: 20 };
const config: EnemyConfig = { ...baseConfig, buildOrder: ["power", "refinery", "factory"] };
const ordered: EnemyConfig = { ...config, buildOrder: ["power", "barracks", "factory"] };

function stuck(overrides: Partial<AiSnapshot> = {}): AiSnapshot {
  return snapshot({
    structures: built("power", "refinery"),
    unplaceableStructures: ["factory"],
    slabSites: { factory: SITE },
    ...overrides,
  });
}

const laying = [{ type: "placeSlab", player: 2, ...SITE }];

describe("planSlabs", () => {
  it("lays the next slab tile for a build-order structure that has no site", () => {
    expect(planSlabs(stuck(), config)).toEqual(laying);
  });

  it("lays nothing when the snapshot offers no tile", () => {
    expect(planSlabs(stuck({ slabSites: {} }), config)).toEqual([]);
  });

  it("lays nothing for a structure the seat already owns", () => {
    const owned = built("power", "refinery", "factory");
    expect(planSlabs(stuck({ structures: owned }), config)).toEqual([]);
  });

  it("lays nothing for a structure the seat has queued", () => {
    const queued = [{ defId: "factory", remaining: 10 }];
    expect(planSlabs(stuck({ pendingStructures: queued }), config)).toEqual([]);
  });

  it("lays nothing for a structure outside the build order", () => {
    const snap = stuck({
      unplaceableStructures: ["emplacement"],
      slabSites: { emplacement: SITE },
    });
    expect(planSlabs(snap, config)).toEqual([]);
  });

  it("lays nothing for a structure that is placeable but has a tile listed", () => {
    expect(planSlabs(stuck({ unplaceableStructures: [] }), config)).toEqual([]);
  });

  it("waits until the structure requirements are owned", () => {
    expect(planSlabs(stuck({ structures: built("power") }), config)).toEqual([]);
  });

  it("keeps the price of the structure in hand, so it never starves what it lays for", () => {
    expect(planSlabs(stuck({ supplies: FACTORY_COST + SLAB_COST }), config)).toEqual(laying);
    expect(planSlabs(stuck({ supplies: FACTORY_COST + SLAB_COST - 1 }), config)).toEqual([]);
  });

  it("counts what queued items still owe against the supplies", () => {
    const owing = [{ defId: "infantry", remaining: 100, producerId: 20 }];
    const snap = stuck({ supplies: FACTORY_COST + SLAB_COST + 99, pendingUnits: owing });
    expect(planSlabs(snap, config)).toEqual([]);
    expect(planSlabs({ ...snap, supplies: snap.supplies + 1 }, config)).toEqual(laying);
  });

  it("uses the slab price the snapshot states", () => {
    const snap = stuck({ supplies: FACTORY_COST + 50, slabCost: 51 });
    expect(planSlabs(snap, config)).toEqual([]);
    expect(planSlabs({ ...snap, slabCost: 50 }, config)).toEqual(laying);
  });

  it("serves the first build-order entry that lacks a site", () => {
    const snap = stuck({
      unplaceableStructures: ["factory", "barracks"],
      slabSites: { factory: SITE, barracks: OTHER_SITE },
    });
    expect(planSlabs(snap, ordered)).toEqual([{ type: "placeSlab", player: 2, ...OTHER_SITE }]);
  });

  it("skips an entry without a tile to serve the next one", () => {
    const snap = stuck({
      unplaceableStructures: ["barracks", "factory"],
      slabSites: { factory: SITE },
    });
    expect(planSlabs(snap, ordered)).toEqual(laying);
  });
});

describe("planEnemyCommands with a structure that has no site", () => {
  const plan = (snap: AiSnapshot): string[] =>
    planEnemyCommands(snap, config, 0, EMPTY_AI_MEMORY).commands.map(({ type }) => type);

  it("lays a slab instead of queueing the structure", () => {
    expect(plan(stuck())).toContain("placeSlab");
    expect(plan(stuck())).not.toContain("queueStructure");
  });

  it("lays at most one slab a think", () => {
    expect(plan(stuck()).filter((type) => type === "placeSlab")).toHaveLength(1);
  });

  it("lays none when no tile is offered", () => {
    expect(plan(stuck({ slabSites: {} }))).not.toContain("placeSlab");
  });
});

describe("planEnemyCommands when the probe also wants a unit", () => {
  const withDefence: EnemyConfig = {
    ...restrained,
    buildOrder: [...restrained.buildOrder, "emplacement"],
  };
  const wantsBoth = snapshot({
    structures: economy,
    units: [harvester],
    unplaceableStructures: ["emplacement"],
    slabSites: { emplacement: SITE },
  });

  it("lays the slab before it stocks the probe", () => {
    const { commands } = planEnemyCommands(wantsBoth, withDefence, PROBE_TICK, NO_PROBE_YET);
    expect(commands).toEqual([{ type: "placeSlab", player: 2, ...SITE }]);
  });

  it("stocks the probe once no tile is offered", () => {
    const quiet = { ...wantsBoth, slabSites: {} };
    const { commands } = planEnemyCommands(quiet, withDefence, PROBE_TICK, NO_PROBE_YET);
    expect(commands.map(({ type }) => type)).toEqual(["queueUnit"]);
  });
});
