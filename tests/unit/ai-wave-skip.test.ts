import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import { DEFAULT_WAVE_GRACE_TICKS, EMPTY_AI_MEMORY, type EnemyConfig } from "../../src/ai/types";
import { built, config, plan, snapshot, unit } from "./support/aiFixtures";

const economy = built("power", "refinery", "barracks", "factory");
const harvester = unit(46, "harvester", "harvesting");
const [wave] = config.waves;

const withGrace = (graceTicks: number): EnemyConfig => ({ ...config, graceTicks });
const attacks = (cfg: EnemyConfig, ids: number[], tick: number): number[][] =>
  plan(
    snapshot({ structures: economy, units: [harvester, ...ids.map((i) => unit(i, "infantry"))] }),
    cfg,
    tick,
  ).flatMap((c) => (c.type === "attackMove" ? [c.unitIds] : []));

describe("stocking follows the launch decision", () => {
  const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
  const run = planEnemyCommands(snap, config, wave.tick + config.graceTicks, EMPTY_AI_MEMORY);

  it("launches the partial force and advances the memory", () => {
    expect(run.commands.filter((c) => c.type === "attackMove")).toHaveLength(1);
    expect(run.memory).toEqual({ launchedWaves: 1 });
  });

  it("does not queue a unit for the wave that is launching", () => {
    const queued = run.commands.filter((c) => c.type === "queueUnit");
    expect(queued.map((c) => c.unitId)).not.toContain("infantry");
  });

  it("stocks the next wave composition instead", () => {
    const queued = run.commands.filter((c) => c.type === "queueUnit");
    expect(queued.map((c) => c.unitId)).toEqual(["medium-tank"]);
  });
});

describe("units sent by the launch do not count as stock", () => {
  it("queues the unit again when the next wave uses the same type", () => {
    const same: EnemyConfig = {
      ...config,
      waves: [
        { tick: 100, units: ["infantry"] },
        { tick: 900, units: ["infantry"] },
      ],
    };
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const run = planEnemyCommands(snap, same, 100, EMPTY_AI_MEMORY);
    expect(run.commands.filter((c) => c.type === "queueUnit").map((c) => c.unitId)).toEqual([
      "infantry",
    ]);
  });
});

describe("empty wave groups", () => {
  const empty: EnemyConfig = {
    ...config,
    waves: [
      { tick: 100, units: [] },
      { tick: 200, units: ["infantry"] },
    ],
  };

  it("skips an empty group without an attack and launches the next wave", () => {
    expect(attacks(empty, [41], 200)).toEqual([[41]]);
  });

  it("advances the memory past the launched wave and does not relaunch it", () => {
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const first = planEnemyCommands(snap, empty, 200, EMPTY_AI_MEMORY);
    expect(first.memory).toEqual({ launchedWaves: 2 });
    const second = planEnemyCommands(snap, empty, 200, first.memory);
    expect(second.commands.filter((c) => c.type === "attackMove")).toEqual([]);
  });

  it("advances the memory past the empty group alone", () => {
    const snap = snapshot({ structures: economy, units: [harvester] });
    const run = planEnemyCommands(snap, empty, 100, EMPTY_AI_MEMORY);
    expect(run.commands.filter((c) => c.type === "attackMove")).toEqual([]);
    expect(run.memory).toEqual({ launchedWaves: 1 });
  });

  it("skips two empty groups back to back in one call", () => {
    const double: EnemyConfig = {
      ...config,
      waves: [
        { tick: 100, units: [] },
        { tick: 150, units: [] },
        { tick: 200, units: ["infantry"] },
      ],
    };
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const run = planEnemyCommands(snap, double, 200, EMPTY_AI_MEMORY);
    expect(run.commands.filter((c) => c.type === "attackMove").map((c) => c.unitIds)).toEqual([
      [41],
    ]);
    expect(run.memory).toEqual({ launchedWaves: 3 });
  });

  it("skips an empty group between waves and after the last", () => {
    const middle: EnemyConfig = {
      ...config,
      waves: [
        { tick: 100, units: ["infantry"] },
        { tick: 150, units: [] },
        { tick: 200, units: ["infantry"] },
        { tick: 300, units: [] },
      ],
    };
    const snap = snapshot({ structures: economy, units: [harvester, unit(41, "infantry")] });
    const first = planEnemyCommands(snap, middle, 100, EMPTY_AI_MEMORY);
    expect(first.memory).toEqual({ launchedWaves: 2 });
    const second = planEnemyCommands(snap, middle, 200, first.memory);
    expect(second.memory).toEqual({ launchedWaves: 4 });
  });
});

describe("invalid graceTicks", () => {
  const partial = [41];
  const defaultEnd = wave.tick + DEFAULT_WAVE_GRACE_TICKS;
  const twoWave: EnemyConfig = {
    ...config,
    waves: [{ tick: 600, units: ["infantry", "infantry"] }],
  };

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 0.5, 2 ** 53, 1e20])(
    "falls back to the default grace for %s",
    (graceTicks) => {
      const cfg = { ...twoWave, graceTicks };
      expect(attacks(cfg, partial, defaultEnd - 1)).toEqual([]);
      expect(attacks(cfg, partial, defaultEnd)).toEqual([[41]]);
    },
  );
});

describe("graceTicks of zero", () => {
  const cfg = withGrace(0);

  it("launches whatever is idle at exactly the wave tick", () => {
    expect(attacks(cfg, [41], wave.tick)).toEqual([[41]]);
  });

  it("launches nothing one tick earlier", () => {
    expect(attacks(cfg, [41], wave.tick - 1)).toEqual([]);
  });

  it("never launches with zero idle units", () => {
    expect(attacks(cfg, [], wave.tick)).toEqual([]);
    expect(attacks(cfg, [], wave.tick + 5000)).toEqual([]);
  });
});
