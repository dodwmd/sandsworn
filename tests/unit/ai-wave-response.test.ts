import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import {
  EMPTY_AI_MEMORY,
  type AiCommand,
  type AiMemory,
  type EnemyConfig,
  type OwnedUnit,
  type WaveMemory,
} from "../../src/ai/types";
import { built, config as base, snapshot, unit } from "./support/aiFixtures";

const config: EnemyConfig = { ...base, response: { retreatLossPercent: 50, defenceRadius: 8 } };
const economy = built("power", "refinery", "barracks", "factory");
const wave = [unit(41, "infantry"), unit(42, "infantry"), unit(43, "scout-buggy")];
const launched = planEnemyCommands(
  snapshot({ structures: economy, units: wave }),
  config,
  1200,
  EMPTY_AI_MEMORY,
);
function requireWave(memory: AiMemory): WaveMemory {
  if (memory.wave === undefined) throw new Error("no wave tracked");
  return memory.wave;
}

const tracked = requireWave(launched.memory);

function moves(commands: AiCommand[]): AiCommand[] {
  return commands.filter((c) => c.type === "attackMove");
}

function busy(...ids: number[]): OwnedUnit[] {
  return wave.filter((u) => ids.includes(u.id)).map((u) => ({ ...u, activity: "busy" }));
}

function spentMemory(): AiMemory {
  return { ...launched.memory, wave: { ...tracked, spent: true } };
}

describe("wave tracking", () => {
  it("records the launched units when a response block is set", () => {
    expect(tracked).toMatchObject({ size: 3, spent: false });
    expect(tracked.units.map((u) => u.id)).toEqual([41, 42, 43]);
  });

  it("records nothing without a response block", () => {
    const snap = snapshot({ structures: economy, units: wave });
    const plain = planEnemyCommands(snap, base, 1200, EMPTY_AI_MEMORY);
    expect(plain.memory).toEqual({ launchedWaves: 1 });
  });
});

describe("retreat", () => {
  it("withdraws survivors to the base once losses pass the threshold and marks the wave spent", () => {
    const snap = snapshot({ structures: economy, units: busy(43) });
    const run = planEnemyCommands(snap, config, 1300, launched.memory);
    expect(moves(run.commands)).toEqual([{ type: "attackMove", unitIds: [43], x: 83, y: 14 }]);
    expect(run.memory.wave?.spent).toBe(true);
  });

  it("does not retreat when losses equal the threshold exactly", () => {
    const four: AiMemory = { ...launched.memory, wave: { ...tracked, size: 4 } };
    const snap = snapshot({ structures: economy, units: busy(42, 43) });
    const run = planEnemyCommands(snap, config, 1300, four);
    expect(run.memory.wave?.spent).toBe(false);
    expect(moves(run.commands)).toEqual([]);
  });

  it("stays spent and issues no further orders until the next wave launches", () => {
    const home = snapshot({
      structures: economy,
      units: [unit(43, "scout-buggy")],
      visibleEnemyStructures: [{ id: 1, defId: "yard", x: 10, y: 57 }],
    });
    const run = planEnemyCommands(home, config, 1320, spentMemory());
    expect(moves(run.commands)).toEqual([]);
    expect(run.memory.wave?.spent).toBe(true);
  });

  it("marks a wave with no survivors spent without a command", () => {
    const run = planEnemyCommands(snapshot({ structures: economy }), config, 1300, launched.memory);
    expect(moves(run.commands)).toEqual([]);
    expect(run.memory.wave?.spent).toBe(true);
  });

  it("lets the next wave replace the spent one", () => {
    const snap = snapshot({ structures: economy, units: [unit(50, "medium-tank")] });
    const next = planEnemyCommands(snap, config, 1300, spentMemory());
    expect(next.memory.wave).toMatchObject({ size: 1, spent: false });
  });

  it("does not count a reused id of another kind of unit as a survivor", () => {
    const strangers: OwnedUnit[] = [41, 42].map((id) => ({
      ...unit(id, "harvester"),
      activity: "busy",
    }));
    const two: AiMemory = { ...launched.memory, wave: { ...tracked, size: 2 } };
    const snap = snapshot({ structures: economy, units: strangers });
    expect(planEnemyCommands(snap, config, 1300, two).memory.wave?.spent).toBe(true);
  });
});

describe("retarget", () => {
  it("sends idle survivors to the nearest seen player structure", () => {
    const snap = snapshot({
      structures: economy,
      units: wave,
      visibleEnemyStructures: [
        { id: 1, defId: "yard", x: 10, y: 57 },
        { id: 2, defId: "power", x: 75, y: 25 },
      ],
    });
    const run = planEnemyCommands(snap, config, 1300, launched.memory);
    expect(moves(run.commands)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 75, y: 25 },
    ]);
  });

  it("patrols seen glint fields in turn when no structure is seen", () => {
    const glintSites = [
      { x: 30, y: 30 },
      { x: 40, y: 40 },
    ];
    const snap = snapshot({ structures: economy, units: wave, glintSites });
    const first = planEnemyCommands(snap, config, 1300, launched.memory);
    const second = planEnemyCommands(snap, config, 1320, first.memory);
    expect(moves(first.commands)[0]).toMatchObject({ x: 30, y: 30 });
    expect(moves(second.commands)[0]).toMatchObject({ x: 40, y: 40 });
  });

  it("holds when it sees nothing at all", () => {
    const snap = snapshot({ structures: economy, units: wave });
    expect(moves(planEnemyCommands(snap, config, 1300, launched.memory).commands)).toEqual([]);
  });

  it("leaves units that are still busy alone", () => {
    const snap = snapshot({
      structures: economy,
      units: busy(41, 42, 43),
      visibleEnemyStructures: [{ id: 1, defId: "yard", x: 10, y: 57 }],
    });
    expect(moves(planEnemyCommands(snap, config, 1300, launched.memory).commands)).toEqual([]);
  });
});

describe("retarget without churn", () => {
  const seen = [{ id: 2, defId: "power", x: 75, y: 25 }];
  const parked = wave.map((u) => ({ ...u, x: 76, y: 24 }));

  it("gives no new order to survivors already beside the structure", () => {
    const snap = snapshot({ structures: economy, units: parked, visibleEnemyStructures: seen });
    expect(moves(planEnemyCommands(snap, config, 1300, launched.memory).commands)).toEqual([]);
  });

  it("orders only the survivors that are still away", () => {
    const units = [parked[0], wave[1]];
    const snap = snapshot({ structures: economy, units, visibleEnemyStructures: seen });
    const sent = moves(planEnemyCommands(snap, config, 1300, launched.memory).commands);
    expect(sent).toEqual([{ type: "attackMove", unitIds: [42], x: 75, y: 25 }]);
  });

  it("issues no order across many thinks while the wave stays parked", () => {
    const snap = snapshot({ structures: economy, units: parked, visibleEnemyStructures: seen });
    let memory = launched.memory;
    let orders = 0;
    for (let tick = 1300; tick < 1300 + 200 * 20; tick += 20) {
      const run = planEnemyCommands(snap, config, tick, memory);
      orders += moves(run.commands).length;
      memory = run.memory;
    }
    expect(orders).toBe(0);
  });
});

describe("survivors by id", () => {
  it("does not take a unit that reuses a dead wave unit's id for a survivor", () => {
    const gone = snapshot({ structures: economy, units: busy(41, 42) });
    const first = planEnemyCommands(gone, config, 1300, launched.memory);
    const reused = snapshot({
      structures: economy,
      units: [...busy(41, 42), unit(43, "scout-buggy")],
      visibleEnemyStructures: [{ id: 2, defId: "power", x: 75, y: 25 }],
    });
    const second = planEnemyCommands(reused, config, 1320, first.memory);
    expect(moves(second.commands)).toEqual([]);
    expect(second.memory.wave?.units.map((u) => u.id)).toEqual([41, 42]);
  });
});

describe("no base to withdraw to", () => {
  const thin = snapshot({ structures: [{ id: 9, defId: "power", x: 60, y: 60 }], units: busy(43) });

  it("falls back to the first structure when there is no yard", () => {
    const run = planEnemyCommands(thin, config, 1300, launched.memory);
    expect(moves(run.commands)).toEqual([{ type: "attackMove", unitIds: [43], x: 60, y: 60 }]);
  });

  it("marks the wave spent without a command when there is no structure", () => {
    const none = snapshot({ structures: [], units: busy(43) });
    const run = planEnemyCommands(none, config, 1300, launched.memory);
    expect(moves(run.commands)).toEqual([]);
    expect(run.memory.wave?.spent).toBe(true);
  });
});

describe("patrol fields", () => {
  it("skips glint fields beside the enemy's own structures", () => {
    const glintSites = [
      { x: 84, y: 15 },
      { x: 30, y: 30 },
    ];
    const snap = snapshot({ structures: economy, units: wave, glintSites });
    const run = planEnemyCommands(snap, config, 1300, launched.memory);
    expect(moves(run.commands)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 30, y: 30 },
    ]);
  });

  it("holds when every seen field is beside its own structures", () => {
    const snap = snapshot({ structures: economy, units: wave, glintSites: [{ x: 84, y: 15 }] });
    expect(moves(planEnemyCommands(snap, config, 1300, launched.memory).commands)).toEqual([]);
  });
});

describe("arrival threshold", () => {
  const structure = { id: 2, defId: "power", x: 75, y: 25 };
  const at = (id: number, x: number, y: number): OwnedUnit => ({ ...unit(id, "infantry"), x, y });
  const ofSize = (size: number): AiMemory => ({
    ...launched.memory,
    wave: { ...tracked, size },
  });
  const sentTo = (units: OwnedUnit[]): AiCommand[] => {
    const snap = snapshot({ structures: economy, units, visibleEnemyStructures: [structure] });
    return moves(planEnemyCommands(snap, config, 1300, ofSize(units.length)).commands);
  };

  it.each([
    ["east", 78, 25],
    ["west", 72, 25],
    ["south", 75, 28],
    ["north", 75, 22],
  ])("a survivor exactly 3 tiles %s of the structure gets no order", (_side, x, y) => {
    expect(sentTo([at(41, x, y)])).toEqual([]);
  });

  it.each([
    ["east", 79, 25],
    ["west", 71, 25],
    ["south", 75, 29],
    ["north", 75, 21],
  ])("a survivor 4 tiles %s of the structure is sent", (_side, x, y) => {
    expect(sentTo([at(41, x, y)])).toEqual([{ type: "attackMove", unitIds: [41], x: 75, y: 25 }]);
  });

  it("picks the structure nearest the first survivor that still has to move", () => {
    const far = { id: 3, defId: "power", x: 20, y: 20 };
    const snap = snapshot({
      structures: economy,
      units: [at(41, 76, 24), at(42, 30, 20)],
      visibleEnemyStructures: [structure, far],
    });
    const sent = moves(planEnemyCommands(snap, config, 1300, ofSize(2)).commands);
    expect(sent).toEqual([{ type: "attackMove", unitIds: [42], x: 20, y: 20 }]);
  });

  it("takes the first listed structure when two are equally near", () => {
    const first = { id: 2, defId: "power", x: 40, y: 40 };
    const second = { id: 3, defId: "power", x: 40, y: 50 };
    const snap = snapshot({
      structures: economy,
      units: [at(41, 40, 45)],
      visibleEnemyStructures: [first, second],
    });
    const sent = moves(planEnemyCommands(snap, config, 1300, ofSize(1)).commands);
    expect(sent).toEqual([{ type: "attackMove", unitIds: [41], x: 40, y: 40 }]);
  });
});

describe("pruned wave on every path", () => {
  const gone = wave.slice(0, 2);

  it("keeps only the survivors after a patrol order", () => {
    const glintSites = [{ x: 30, y: 30 }];
    const snap = snapshot({ structures: economy, units: gone, glintSites });
    const run = planEnemyCommands(snap, config, 1300, launched.memory);
    expect(run.memory.wave?.units.map((u) => u.id)).toEqual([41, 42]);
    expect(run.memory.wave?.patrolStep).toBe(1);
  });

  it("keeps only the survivors after a retreat", () => {
    const snap = snapshot({ structures: economy, units: busy(43) });
    const run = planEnemyCommands(snap, config, 1300, launched.memory);
    expect(run.memory.wave?.units.map((u) => u.id)).toEqual([43]);
  });

  it("does not advance the patrol when no survivor is idle", () => {
    const snap = snapshot({
      structures: economy,
      units: busy(41, 42, 43),
      glintSites: [{ x: 30, y: 30 }],
    });
    const run = planEnemyCommands(snap, config, 1300, launched.memory);
    expect(moves(run.commands)).toEqual([]);
    expect(run.memory.wave?.patrolStep).toBe(0);
  });
});

describe("own glint field radius", () => {
  const home = [{ id: 9, defId: "power", x: 60, y: 60 }];
  const patrolTo = (x: number): AiCommand[] => {
    const snap = snapshot({ structures: home, units: wave, glintSites: [{ x, y: 60 }] });
    return moves(planEnemyCommands(snap, config, 1300, launched.memory).commands);
  };

  it("skips a field exactly the defence radius from an own structure", () => {
    expect(patrolTo(68)).toEqual([]);
  });

  it("walks a field one tile past the defence radius", () => {
    expect(patrolTo(69)).toHaveLength(1);
  });
});
