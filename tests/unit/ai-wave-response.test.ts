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
