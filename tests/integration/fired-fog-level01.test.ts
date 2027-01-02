import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { VISIBLE } from "../../src/shared/fogState";
import { createDefLookup } from "../../src/sim/defs";
import type { Sim } from "../../src/sim/tick";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const HUMAN = 0;
const ENEMY = 1;
const MAP_WIDTH = 96;
const TICKS = 120;

function artilleryDuelScene(): Sim {
  const level = withoutWyrms(requireLevel(data, "level-01"));
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
    level,
  );
  const tank = spawnShipped(sim, defs, "medium-tank", { owner: HUMAN, x: 40, y: 40 });
  sim.submit({ type: "holdPosition", unitIds: [tank] }, HUMAN);
  spawnShipped(sim, defs, "lifter", { owner: HUMAN, x: 36, y: 40 });
  spawnShipped(sim, defs, "artillery", { owner: ENEMY, x: 52, y: 40 });
  return sim;
}

interface Delivered {
  readonly human: Record<string, unknown>[];
  readonly enemy: Record<string, unknown>[];
  readonly hiddenEnds: number;
}

function hiddenEndsOf(sim: Sim, player: number, events: Record<string, unknown>[]): number {
  const message = buildSnapshot(sim, [], player).message;
  const visible = (x: unknown, y: unknown): boolean =>
    message.vis[Math.floor(Number(y)) * MAP_WIDTH + Math.floor(Number(x))] === VISIBLE;
  return events.filter((event) => {
    const foreignShooter = event.owner !== player && event.x !== undefined;
    const hiddenShooter = foreignShooter && !visible(event.x, event.y);
    const hiddenTarget = event.targetX !== undefined && !visible(event.targetX, event.targetY);
    return hiddenShooter || hiddenTarget;
  }).length;
}

function play(): Delivered {
  const sim = artilleryDuelScene();
  const human: Record<string, unknown>[] = [];
  const enemy: Record<string, unknown>[] = [];
  let hiddenEnds = 0;
  for (let tick = 0; tick < TICKS; tick++) {
    const raw = sim.step();
    for (const [player, into] of [
      [HUMAN, human],
      [ENEMY, enemy],
    ] as const) {
      const events = buildSnapshot(sim, raw, player).message.events.filter(
        (event) => event.type === "unitFired",
      );
      into.push(...events);
      hiddenEnds += hiddenEndsOf(sim, player, events);
    }
  }
  return { human, enemy, hiddenEnds };
}

describe("unitFired through buildSnapshot on level-01", () => {
  const delivered = play();

  it("fires at all, so the checks below are not vacuous", () => {
    expect(delivered.human.length).toBeGreaterThan(0);
    expect(delivered.enemy.length).toBeGreaterThan(0);
  });

  it("gives the seat that sees only the impact no shooter id or position", () => {
    for (const event of delivered.human) {
      expect(Object.keys(event).sort((a, b) => a.localeCompare(b))).toEqual([
        "owner",
        "targetX",
        "targetY",
        "type",
      ]);
      expect(event.owner).toBe(ENEMY);
    }
  });

  it("gives the artillery's seat only the muzzle when the target is out of its sight", () => {
    for (const event of delivered.enemy) {
      expect(Object.keys(event).sort((a, b) => a.localeCompare(b))).toEqual([
        "id",
        "owner",
        "type",
        "x",
        "y",
      ]);
      expect(event.owner).toBe(ENEMY);
    }
  });

  it("delivers no end on a tile the seat cannot see", () => {
    expect(delivered.hiddenEnds).toBe(0);
  });
});
