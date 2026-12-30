import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import type { AiCommand, AiSnapshot, OwnedUnit } from "../../src/ai/types";
import { config, plan, snapshot, unit } from "./support/aiFixtures";
import {
  HOME_RADIUS,
  PROBE_DONE,
  PROBE_TICK,
  NO_PROBE_YET,
  attacks,
  buggiesQueued,
  economy,
  firstWave,
  harvester,
  restrained,
  run,
  secondWave,
  waveForce,
  FALLBACK,
} from "./support/restraintFixtures";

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

  it("is not opened by a scout that is merely close to the base", () => {
    const result = run(700, { units: [harvester, ...waveForce, unit(60, "infantry")] });
    expect(result.memory.contactTick).toBeUndefined();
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
    const memory = { ...PROBE_DONE, contactTick: 50 };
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

const atHome = (
  id: number,
  defId: string,
  activity: OwnedUnit["activity"] = "idle",
): ReturnType<typeof unit> => ({ ...unit(id, defId, activity), x: 82, y: 19 });

const BUGGY_43 = { id: 43, defId: "scout-buggy" };
const YARD_X = 83;
const YARD_Y = 14;
const at = (id: number, dx: number, dy = 0): OwnedUnit => ({
  ...unit(id, "scout-buggy"),
  x: YARD_X + dx,
  y: YARD_Y + dy,
});

describe("the contact latch is stable across thinks", () => {
  it("keeps the first contact tick while the trigger still holds", () => {
    const first = run(700, { engaged: true });
    const second = run(720, { engaged: true }, first.memory);
    expect(second.memory.contactTick).toBe(700);
  });

  it("launches authored wave 2 at its tick shifted by the first contact only", () => {
    const contact = 4000;
    const shift = contact - firstWave.tick;
    const tank = { units: [harvester, unit(44, "medium-tank")], engaged: true };
    const memory = { ...PROBE_DONE, launchedWaves: 1, contactTick: contact };
    expect(attacks(run(secondWave.tick + shift - 20, tank, memory).commands)).toEqual([]);
    const launch = run(secondWave.tick + shift, tank, memory);
    expect(attacks(launch.commands)).toHaveLength(1);
    expect(launch.memory.contactTick).toBe(contact);
  });
});

describe("the probe", () => {
  const idleBuggy = [harvester, ...waveForce];

  it("does not leave before its tick", () => {
    expect(attacks(run(PROBE_TICK - 1, { units: idleBuggy }, NO_PROBE_YET).commands)).toEqual([]);
  });

  it("sends exactly the listed units at its tick and records them", () => {
    const result = run(PROBE_TICK, { units: idleBuggy }, NO_PROBE_YET);
    expect(attacks(result.commands)).toEqual([{ type: "attackMove", unitIds: [43], x: 11, y: 57 }]);
    expect(result.memory.probe).toEqual({ left: false, sent: [BUGGY_43], failed: [] });
  });

  it("goes only once while its unit is away, busy or dead", () => {
    const away = { ...PROBE_DONE, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const busy = [harvester, unit(43, "scout-buggy", "busy"), unit(44, "scout-buggy")];
    for (const units of [idleBuggy, busy, [harvester]]) {
      expect(attacks(run(PROBE_TICK + 100, { units }, away).commands)).toEqual([]);
    }
  });

  it("sends another idle scout when the probe is still idle at home on a later think", () => {
    const stuck = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const units = [harvester, atHome(43, "scout-buggy"), unit(44, "scout-buggy")];
    const result = run(PROBE_TICK + 20, { units }, stuck);
    expect(attacks(result.commands)).toEqual([{ type: "attackMove", unitIds: [44], x: 11, y: 57 }]);
    expect(result.memory.probe).toEqual({
      left: false,
      sent: [{ id: 44, defId: "scout-buggy" }],
      failed: [43],
    });
  });

  it("stocks a replacement instead of reusing the stuck scout, and remembers it failed", () => {
    const stuck = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const units = [harvester, atHome(43, "scout-buggy")];
    const result = run(PROBE_TICK + 20, { units }, stuck);
    expect(attacks(result.commands)).toEqual([]);
    expect(buggiesQueued(result.commands)).toHaveLength(1);
    expect(result.memory.probe).toEqual({ left: false, sent: [], failed: [43] });
  });

  it("does not call a sent scout stalled while it is busy at home", () => {
    const stuck = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const units = [harvester, atHome(43, "scout-buggy", "busy"), unit(44, "scout-buggy")];
    const result = run(PROBE_TICK + 20, { units }, stuck);
    expect(attacks(result.commands)).toEqual([]);
    expect(result.memory.probe).toEqual({ left: true, sent: [], failed: [] });
  });

  it("measures the stall radius as Chebyshev distance, on the y axis too", () => {
    const stuck = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const stalled = (unitAt: OwnedUnit): readonly number[] | undefined =>
      run(PROBE_TICK + 20, { units: [harvester, unitAt] }, stuck).memory.probe?.failed;
    expect(stalled(at(43, 0, -HOME_RADIUS))).toEqual([43]);
    expect(stalled(at(43, 0, -HOME_RADIUS - 1))).toEqual([]);
  });

  it("never re-reads a probe once it was seen away, even if its id comes back at home", () => {
    const sent = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const away = run(
      PROBE_TICK + 20,
      { units: [harvester, atHome(43, "scout-buggy", "busy")] },
      sent,
    );
    expect(away.memory.probe).toEqual({ left: true, sent: [], failed: [] });
    const reused = [harvester, atHome(43, "infantry"), unit(44, "scout-buggy")];
    const later = run(PROBE_TICK + 400, { units: reused }, away.memory);
    expect(attacks(later.commands)).toEqual([]);
    expect(buggiesQueued(later.commands)).toEqual([]);
    expect(later.memory.probe).toEqual({ left: true, sent: [], failed: [] });
  });

  it("does not take a different unit type under the sent id for the stalled probe", () => {
    const sent = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const other = [harvester, atHome(43, "infantry"), unit(44, "scout-buggy")];
    const result = run(PROBE_TICK + 20, { units: other }, sent);
    expect(attacks(result.commands)).toEqual([]);
    expect(result.memory.probe).toEqual({ left: true, sent: [], failed: [] });
  });

  it("does not take another idle scout at home for the sent one that left", () => {
    const sent = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const units = [harvester, unit(43, "scout-buggy", "busy"), atHome(44, "scout-buggy")];
    const result = run(PROBE_TICK + 20, { units }, sent);
    expect(attacks(result.commands)).toEqual([]);
    expect(result.memory.probe).toEqual({ left: true, sent: [], failed: [] });
  });

  it("counts a probe that is gone as having left", () => {
    const sent = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const result = run(PROBE_TICK + 20, { units: [harvester] }, sent);
    expect(result.memory.probe).toEqual({ left: true, sent: [], failed: [] });
  });

  it("still sends a replacement after two failures and stops at the third", () => {
    const twice = { launchedWaves: 0, probe: { left: false, sent: [], failed: [1, 2] } };
    const units = [harvester, unit(44, "scout-buggy")];
    expect(attacks(run(PROBE_TICK + 20, { units }, twice).commands)).toHaveLength(1);
    const stuck = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [1, 2] } };
    const third = run(PROBE_TICK + 20, { units: [harvester, atHome(43, "scout-buggy")] }, stuck);
    expect(attacks(third.commands)).toEqual([]);
    expect(buggiesQueued(third.commands)).toEqual([]);
  });

  it("calls an idle sent scout stalled at exactly the home radius, not one tile beyond", () => {
    const stuck = { launchedWaves: 0, probe: { left: false, sent: [BUGGY_43], failed: [] } };
    const edge = run(PROBE_TICK + 20, { units: [harvester, at(43, HOME_RADIUS)] }, stuck);
    expect(edge.memory.probe?.failed).toEqual([43]);
    const beyond = run(PROBE_TICK + 20, { units: [harvester, at(43, HOME_RADIUS + 1)] }, stuck);
    expect(beyond.memory.probe).toEqual({ left: true, sent: [], failed: [] });
  });

  it("stops trying after three stuck scouts", () => {
    const spent = { launchedWaves: 0, probe: { left: false, sent: [], failed: [1, 2, 3] } };
    const commands = run(PROBE_TICK + 20, { units: idleBuggy }, spent).commands;
    expect(attacks(commands)).toEqual([]);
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

  it("stocks it even when no wave wants it, and only once", () => {
    const noWaves = { ...restrained, waves: [] };
    const idleInfantry = [harvester, unit(41, "infantry")];
    const queued = (pendingUnits: AiSnapshot["pendingUnits"]): AiCommand[] =>
      buggiesQueued(
        planEnemyCommands(
          snapshot({ structures: economy, units: idleInfantry, pendingUnits }),
          noWaves,
          PROBE_TICK,
          NO_PROBE_YET,
        ).commands,
      );
    expect(queued([])).toHaveLength(1);
    expect(queued([{ defId: "scout-buggy", remaining: 0 }])).toEqual([]);
  });

  it("does not count a busy scout as ready stock", () => {
    const units = [harvester, unit(43, "scout-buggy", "busy")];
    const noWaves = { ...restrained, waves: [] };
    const snap = snapshot({ structures: economy, units });
    const commands = planEnemyCommands(snap, noWaves, PROBE_TICK, NO_PROBE_YET).commands;
    expect(buggiesQueued(commands)).toHaveLength(1);
  });

  it("sends no partial probe when a listed unit is missing", () => {
    const pair = {
      ...restrained,
      restraint: {
        ...restrained.restraint,
        homeRadius: HOME_RADIUS,
        fallbackTick: FALLBACK,
        probe: { tick: PROBE_TICK, units: ["scout-buggy", "scout-buggy"] },
      },
    };
    const snap = snapshot({ structures: economy, units: [harvester, ...waveForce] });
    const commands = planEnemyCommands(snap, pair, PROBE_TICK, NO_PROBE_YET).commands;
    expect(attacks(commands)).toEqual([]);
  });

  it("is skipped when contact already opened the gate", () => {
    const result = run(PROBE_TICK, { units: idleBuggy, engaged: true }, NO_PROBE_YET);
    expect(attacks(result.commands)).toEqual([]);
    expect(result.memory.probe).toBeUndefined();
  });

  it("is never planned for a config without a restraint block", () => {
    const snap = snapshot({ structures: economy, units: idleBuggy });
    expect(attacks(plan(snap, config, PROBE_TICK))).toEqual([]);
  });
});
