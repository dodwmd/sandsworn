import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import type { AiCommand, AiMemory, AiSnapshot, EnemyConfig } from "../../src/ai/types";
import { built, config, plan, snapshot, unit } from "./support/aiFixtures";

const SIGHT = 10;
const FALLBACK = 5000;
const PROBE_TICK = 300;
const [firstWave, secondWave] = config.waves;

const restrained: EnemyConfig = {
  ...config,
  structures: [
    ...config.structures,
    { id: "emplacement", cost: 200, requires: ["barracks"], function: "turret", produces: [] },
  ],
  surplus: { bankThreshold: 500, maxSpareUnits: 1, units: ["infantry"] },
  restraint: {
    sightRadius: SIGHT,
    fallbackTick: FALLBACK,
    probe: { tick: PROBE_TICK, units: ["scout-buggy"] },
    defence: { structure: "emplacement", max: 2 },
  },
};

const economy = built("power", "refinery", "barracks", "factory");
const harvester = unit(46, "harvester", "harvesting");
const waveForce = [unit(41, "infantry"), unit(42, "infantry"), unit(43, "scout-buggy")];
const YARD = { x: 83, y: 14 };
const NO_PROBE_YET = { launchedWaves: 0 };
const PROBE_DONE = { launchedWaves: 0, probeSent: true };

function run(
  tick: number,
  overrides: Partial<AiSnapshot> = {},
  memory?: AiMemory,
): ReturnType<typeof planEnemyCommands> {
  const snap = snapshot({
    structures: economy,
    units: [harvester, ...waveForce],
    ...overrides,
  });
  return planEnemyCommands(snap, restrained, tick, memory ?? PROBE_DONE);
}

const attacks = (commands: AiCommand[]): AiCommand[] =>
  commands.filter((c) => c.type === "attackMove");

const sighted = (distance: number): Partial<AiSnapshot> => ({
  visibleHostileUnits: [{ x: YARD.x + distance, y: YARD.y }],
});

describe("the first wave is gated on contact", () => {
  it("holds a complete wave at and after its tick while nothing has touched the enemy", () => {
    for (const tick of [firstWave.tick, firstWave.tick + 1, FALLBACK - 1]) {
      expect(attacks(run(tick).commands)).toEqual([]);
    }
    expect(run(FALLBACK - 1).memory.contactTick).toBeUndefined();
  });

  it("launches the held wave the moment the seat has been engaged", () => {
    const result = run(700, { engaged: true });
    expect(attacks(result.commands)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 11, y: 57 },
    ]);
    expect(result.memory.contactTick).toBe(700);
  });

  it("opens on a hostile unit sighted exactly the sight radius from a structure", () => {
    expect(run(700, sighted(SIGHT)).memory.contactTick).toBe(700);
  });

  it("stays shut for a hostile unit one tile beyond the sight radius", () => {
    const result = run(700, sighted(SIGHT + 1));
    expect(result.memory.contactTick).toBeUndefined();
    expect(attacks(result.commands)).toEqual([]);
  });

  it("opens by the fallback tick and not one tick before", () => {
    expect(run(FALLBACK - 1).memory.contactTick).toBeUndefined();
    const result = run(FALLBACK);
    expect(result.memory.contactTick).toBe(FALLBACK);
    expect(attacks(result.commands)).toHaveLength(1);
  });

  it("stays open once contact was latched", () => {
    const latched = { launchedWaves: 0, contactTick: 650 };
    const result = run(700, {}, latched);
    expect(result.memory.contactTick).toBe(650);
    expect(attacks(result.commands)).toHaveLength(1);
  });

  it("sends no spare-force wave while the gate is shut", () => {
    const spare = [...waveForce, unit(44, "infantry")];
    const commands = run(firstWave.tick + 10, { units: [harvester, ...spare] }).commands;
    expect(attacks(commands)).toEqual([]);
  });
});

describe("contact survives the memory a wave advance rewrites", () => {
  it("keeps contactTick when an empty wave is skipped", () => {
    const skipping = { ...restrained, waves: [{ tick: 100, units: [] }, secondWave] };
    const memory = { launchedWaves: 0, probeSent: true, contactTick: 50 };
    const snap = snapshot({ structures: economy, units: [harvester] });
    const result = planEnemyCommands(snap, skipping, 200, memory);
    expect(result.memory).toEqual({ ...memory, launchedWaves: 1 });
  });
});

describe("waves after contact keep today's spacing measured from the trigger", () => {
  const spacing = secondWave.tick - firstWave.tick;
  const trigger = 4000;
  const afterFirst = { launchedWaves: 1, contactTick: trigger };
  const tank = [harvester, unit(44, "medium-tank")];

  it("waits the authored spacing after a trigger later than the first wave tick", () => {
    expect(attacks(run(trigger + spacing - 1, { units: tank }, afterFirst).commands)).toEqual([]);
    expect(attacks(run(trigger + spacing, { units: tank }, afterFirst).commands)).toEqual([
      { type: "attackMove", unitIds: [44], x: 11, y: 57 },
    ]);
  });

  it("keeps the authored ticks when contact comes before the first wave tick", () => {
    const early = { launchedWaves: 1, contactTick: 100 };
    expect(attacks(run(secondWave.tick - 1, { units: tank }, early).commands)).toEqual([]);
    expect(attacks(run(secondWave.tick, { units: tank }, early).commands)).toHaveLength(1);
  });

  it("sends the first wave immediately when contact comes after its tick", () => {
    const result = run(trigger, { engaged: true });
    expect(attacks(result.commands)).toHaveLength(1);
    expect(result.memory.launchedWaves).toBe(1);
  });
});

describe("the probe", () => {
  const idleBuggy = [harvester, ...waveForce];

  it("does not leave before its tick", () => {
    expect(attacks(run(PROBE_TICK - 1, { units: idleBuggy }, NO_PROBE_YET).commands)).toEqual([]);
  });

  it("sends exactly the listed units at its tick and records it", () => {
    const result = run(PROBE_TICK, { units: idleBuggy }, NO_PROBE_YET);
    expect(attacks(result.commands)).toEqual([{ type: "attackMove", unitIds: [43], x: 11, y: 57 }]);
    expect(result.memory.probeSent).toBe(true);
  });

  it("goes only once", () => {
    const sent = { launchedWaves: 0, probeSent: true };
    expect(attacks(run(PROBE_TICK + 100, { units: idleBuggy }, sent).commands)).toEqual([]);
  });

  it("stocks the probe unit when none is ready", () => {
    const infantryOnly = [harvester, unit(41, "infantry"), unit(42, "infantry")];
    const queued = run(PROBE_TICK, { units: infantryOnly }, NO_PROBE_YET).commands.filter(
      (c) => c.type === "queueUnit",
    );
    expect(queued).toEqual([
      { type: "queueUnit", player: 2, producerId: 23, unitId: "scout-buggy" },
    ]);
  });

  it("is skipped when contact already opened the gate", () => {
    const result = run(PROBE_TICK, { units: idleBuggy, engaged: true }, NO_PROBE_YET);
    expect(attacks(result.commands)).toEqual([]);
    expect(result.memory.probeSent).toBeUndefined();
  });

  it("is never planned for a config without a restraint block", () => {
    const snap = snapshot({ structures: economy, units: idleBuggy });
    expect(attacks(plan(snap, config, PROBE_TICK))).toEqual([]);
  });
});

describe("spending while the gate is shut", () => {
  const saturated = [harvester, ...waveForce, unit(44, "infantry")];
  const rich = { supplies: 2000, units: saturated };
  const guardPosts = (commands: AiCommand[]): AiCommand[] =>
    commands.filter((c) => c.type === "queueStructure");
  const post = { type: "queueStructure", player: 2, structureId: "emplacement" };

  it("builds a defence once spare units are full and the bank is above the threshold", () => {
    expect(guardPosts(run(1000, rich).commands)).toEqual([post]);
  });

  it("builds none while the bank is at the threshold", () => {
    expect(guardPosts(run(1000, { ...rich, supplies: 500 }).commands)).toEqual([]);
  });

  it("stops at the configured maximum, counting queued and owned ones", () => {
    const owned = built("power", "refinery", "barracks", "factory", "emplacement");
    const full = { ...rich, structures: owned };
    expect(guardPosts(run(1000, full).commands)).toEqual([post]);
    const queued = { ...full, pendingStructures: [{ defId: "emplacement", remaining: 0 }] };
    expect(guardPosts(run(1000, queued).commands)).toEqual([]);
  });

  it("builds none once the gate has opened", () => {
    const open = { launchedWaves: restrained.waves.length, probeSent: true, contactTick: 100 };
    expect(guardPosts(run(1000, rich, open).commands)).toEqual([]);
  });
});
