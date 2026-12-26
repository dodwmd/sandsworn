import { describe, expect, it } from "vitest";
import { planHarvestOrders, planHarvesterQueue } from "../../src/ai/harvesting";
import type { EnemyConfig } from "../../src/ai/types";
import { built, config, pending, snapshot, unit, plan as planFrom } from "./support/aiFixtures";

const ALL_WAVES_LAUNCHED = { launchedWaves: 2 };
const plan: typeof planFrom = (snap, cfg, tick) => planFrom(snap, cfg, tick, ALL_WAVES_LAUNCHED);

const AFTER_WAVES = 5000;
const economy = built("power", "refinery", "barracks", "factory");
const base = { structures: economy, supplies: 1000 };

interface Roster {
  units: ReturnType<typeof unit>[];
  pending: string[];
}
interface Case {
  name: string;
  roster: Roster;
  queues: boolean;
  ordered: number[];
}

const harvesterId = (variant: string): string => (variant === "default" ? "harvester" : variant);

function rosterCases(h: string): Case[] {
  const none: Roster = { units: [], pending: [] };
  return [
    { name: "empty roster", roster: none, queues: true, ordered: [] },
    {
      name: "idle infantry only",
      roster: { ...none, units: [unit(30, "infantry")] },
      queues: true,
      ordered: [],
    },
    {
      name: "pending infantry only",
      roster: { ...none, pending: ["infantry"] },
      queues: true,
      ordered: [],
    },
    {
      name: "idle and pending infantry",
      roster: { units: [unit(30, "infantry")], pending: ["infantry"] },
      queues: true,
      ordered: [],
    },
    {
      name: "idle harvester",
      roster: { ...none, units: [unit(40, h)] },
      queues: false,
      ordered: [40],
    },
    {
      name: "idle harvester beside idle infantry",
      roster: { ...none, units: [unit(30, "infantry"), unit(40, h)] },
      queues: false,
      ordered: [40],
    },
    {
      name: "mining harvester beside idle infantry",
      roster: { ...none, units: [unit(30, "infantry"), unit(40, h, "harvesting")] },
      queues: false,
      ordered: [],
    },
    {
      name: "busy harvester",
      roster: { ...none, units: [unit(40, h, "busy")] },
      queues: false,
      ordered: [],
    },
    { name: "pending harvester", roster: { ...none, pending: [h] }, queues: false, ordered: [] },
    {
      name: "pending harvester and pending infantry beside idle infantry",
      roster: { units: [unit(30, "infantry")], pending: ["infantry", h] },
      queues: false,
      ordered: [],
    },
  ];
}

function variantCases(variant: string): Case[] {
  const cases = rosterCases(harvesterId(variant));
  if (variant === "default") return cases;
  return [
    ...cases,
    {
      name: "idle unit named after the old class",
      roster: { units: [unit(30, "harvester")], pending: [] },
      queues: true,
      ordered: [],
    },
    {
      name: "pending unit named after the old class",
      roster: { units: [], pending: ["harvester"] },
      queues: true,
      ordered: [],
    },
  ];
}

type UnitDef = EnemyConfig["units"][number];
type Position = "first" | "middle" | "last";
const POSITIONS: Position[] = ["first", "middle", "last"];

function placeHarvester(units: UnitDef[], position: Position): UnitDef[] {
  const others = units.filter((u) => u.class !== "harvester");
  const harvester = units.filter((u) => u.class === "harvester");
  const at = { first: 0, middle: 1, last: others.length }[position];
  return [...others.slice(0, at), ...harvester, ...others.slice(at)];
}

function configFor(variant: string, position: Position): EnemyConfig {
  const renamed = variant !== "default";
  return {
    ...config,
    units: placeHarvester(
      config.units.map((u) => (renamed && u.class === "harvester" ? { ...u, id: variant } : u)),
      position,
    ),
    structures: config.structures.map((s) =>
      renamed && s.id === "factory" ? { ...s, produces: ["scout-buggy", variant] } : s,
    ),
  };
}

const configTable = ["default", "sand-hauler"].flatMap((variant) =>
  POSITIONS.map((position) => ({ variant, position, cfg: configFor(variant, position) })),
);

it("covers every harvester position for both classes", () => {
  expect(configTable).toHaveLength(6);
  const lastIds = configTable.map((c) => c.cfg.units.at(-1)?.id);
  expect(lastIds.filter((id) => id === "harvester" || id === "sand-hauler")).toHaveLength(2);
  const indexes = configTable.map((c) => c.cfg.units.findIndex((u) => u.class === "harvester"));
  expect(indexes).toEqual([0, 1, 3, 0, 1, 3]);
});

describe.each(configTable)(
  "harvester identity with the $variant class at $position in config.units",
  ({ variant, cfg }) => {
    const glintSites = [{ x: 74, y: 30 }];
    const id = harvesterId(variant);

    it.each(variantCases(variant))("$name", ({ roster, queues, ordered }) => {
      const snap = snapshot({
        ...base,
        units: roster.units,
        pendingUnits: roster.pending.map((defId) => pending(defId)),
        glintSites,
      });
      const queue = [{ type: "queueUnit", player: 2, producerId: 23, unitId: id }];
      expect(planHarvesterQueue(snap, cfg)).toEqual(queues ? queue : []);
      const orders = ordered.map((unitId) => ({
        type: "harvest",
        unitIds: [unitId],
        x: 74,
        y: 30,
      }));
      expect(planHarvestOrders(snap, cfg)).toEqual(orders);
    });
  },
);

describe("harvester glint choice", () => {
  it("does not queue a harvester without a producer", () => {
    const snap = snapshot({ structures: built("power") });
    const types = plan(snap, config, AFTER_WAVES).map((c) => c.type);
    expect(types).not.toContain("queueUnit");
  });

  it("sends an idle harvester to the nearest known glint", () => {
    const snap = snapshot({
      ...base,
      units: [unit(40, "harvester")],
      glintSites: [
        { x: 10, y: 60 },
        { x: 74, y: 30 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [40], x: 74, y: 30 },
    ]);
  });

  it("leaves an idle harvester alone when no glint is known", () => {
    const snap = snapshot({ ...base, units: [unit(40, "harvester")] });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("picks the nearest glint when it is listed first", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 73, y: 24 },
        { x: 90, y: 40 },
        { x: 10, y: 60 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 73, y: 24 },
    ]);
  });

  it("separates glints that differ only in y", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 72, y: 40 },
        { x: 72, y: 30 },
        { x: 72, y: 26 },
        { x: 72, y: 35 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 72, y: 26 },
    ]);
  });

  it("separates glints that differ only in x", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 90, y: 22 },
        { x: 75, y: 22 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 75, y: 22 },
    ]);
  });

  it("does not redirect a harvester that is already mining or busy", () => {
    const snap = snapshot({
      ...base,
      units: [unit(40, "harvester", "harvesting"), unit(41, "harvester", "busy")],
      glintSites: [{ x: 74, y: 30 }],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("takes the first glint on an equal distance", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 74, y: 22 },
        { x: 70, y: 22 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 74, y: 22 },
    ]);
  });
});
