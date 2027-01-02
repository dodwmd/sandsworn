// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData, type GameData } from "../../src/data/loader";
import { createBattleHost } from "../../src/game/battleHost";
import { EntityKind } from "../../src/sim/defs";
import { VISIBLE } from "../../src/shared/fogState";
import { defIndexOf } from "./support/defIndex";
import { stubCanvasContext } from "./support/controlsHooks";
import { engineHarness } from "./support/engineHarness";
import { transportFactory } from "./support/fakeWorkerTransport";
import type { LevelDef } from "../../src/data/schema";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const base = loadGameData(rawGameContent);
function requireLevel(): LevelDef {
  const found = base.levels.get("level-01");
  if (!found) throw new Error("no level-01");
  return found;
}
const level: LevelDef = requireLevel();
const { objective } = level;
const MAP_WIDTH = level.map.width;
const SHORT_HEIGHT = 40;
const harness = engineHarness();
const ENEMY = 1;
const YARD_X = 20;
const YARD_Y = 10;

function nonSquare(): GameData {
  const shorter = {
    ...level,
    startingSlabs: [],
    map: { ...level.map, height: SHORT_HEIGHT },
  };
  return { ...base, levels: new Map([["level-01", shorter]]) };
}

function setup(data: GameData): {
  root: HTMLElement;
  host: ReturnType<typeof createBattleHost>;
  workers: ReturnType<typeof transportFactory>;
} {
  const root = document.createElement("div");
  const workers = transportFactory();
  const host = createBattleHost({
    engine: harness.engine,
    canvas: document.createElement("canvas"),
    root,
    data,
    createTransport: () => workers.create(),
    onError: vi.fn(),
    onOutcome: vi.fn(),
  });
  return { root, host, workers };
}

function yardRow(): Row {
  const def = defIndexOf(base, "yard");
  return { id: 7, owner: ENEMY, x: YARD_X + 0.5, y: YARD_Y + 0.5, def, kind: EntityKind.structure };
}

function litOnlyAt(x: number, y: number): Uint8Array {
  const vis = new Uint8Array(MAP_WIDTH * MAP_WIDTH);
  vis[y * MAP_WIDTH + x] = VISIBLE;
  return vis;
}

const lines = (root: HTMLElement): (string | null)[] =>
  [...root.querySelectorAll(".ui-objective")].map((node) => node.textContent);

beforeEach(stubCanvasContext);

afterEach(() => {
  harness.engine.dispose();
});

describe("objective line in a battle", () => {
  it("shows the level's objective text while the battle runs and removes it on end", () => {
    const { root, host } = setup(base);
    host.start("level-01", "meridian");
    expect(lines(root)).toEqual([`${objective.win}: ${objective.noneSpotted}`]);
    host.end();
    expect(lines(root)).toEqual([]);
  });

  it("restarts at none spotted on retry after a battle that had seen structures", () => {
    const { root, host, workers } = setup(base);
    host.start("level-01", "meridian");
    const seen = { ...snapshotOfRows(1, [yardRow()]), vis: litOnlyAt(0, 0) };
    workers.created[0].deliver(seen);
    expect(lines(root)).toEqual([
      `${objective.win}: ${objective.countSeen.replace("{count}", "1")}`,
    ]);
    host.end();
    host.start("level-01", "meridian");
    expect(lines(root)).toEqual([`${objective.win}: ${objective.noneSpotted}`]);
    workers.created[1].deliver({ ...snapshotOfRows(1, []), vis: litOnlyAt(0, 0) });
    expect(lines(root)).toEqual([`${objective.win}: ${objective.noneSpotted}`]);
  });

  it("indexes fog by the level width, not its height", () => {
    const { root, host, workers } = setup(nonSquare());
    host.start("level-01", "meridian");
    const seen = { ...snapshotOfRows(1, [yardRow()]), vis: litOnlyAt(0, 0) };
    workers.created[0].deliver(seen);
    const lit = { ...snapshotOfRows(2, []), vis: litOnlyAt(YARD_X, YARD_Y) };
    workers.created[0].deliver(lit);
    expect(lines(root)).toEqual([`${objective.win}: ${objective.noneStanding}`]);
  });

  it("judges a structure gone when any tile of its data footprint is in sight", () => {
    const { root, host, workers } = setup(base);
    host.start("level-01", "meridian");
    workers.created[0].deliver({ ...snapshotOfRows(1, [yardRow()]), vis: litOnlyAt(0, 0) });
    const corner = litOnlyAt(YARD_X + 2, YARD_Y + 2);
    workers.created[0].deliver({ ...snapshotOfRows(2, []), vis: corner });
    expect(lines(root)).toEqual([`${objective.win}: ${objective.noneStanding}`]);
  });
});
