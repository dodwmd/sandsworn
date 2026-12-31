// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createBattleHost } from "../../src/game/battleHost";
import { levelTerrain } from "../../src/game/levelTerrain";
import { GLINT_CODE } from "../../src/shared/terrainCodes";
import { TERRAIN_COLORS } from "../../src/render/terrainData";
import { stubCanvasContext } from "./support/controlsHooks";
import { engineHarness } from "./support/engineHarness";
import { transportFactory } from "./support/fakeWorkerTransport";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const harness = engineHarness();
const COLOR_FLOATS_PER_TILE = 16;
const COLOR_SIZE = 4;

beforeEach(stubCanvasContext);

afterEach(() => {
  harness.engine.dispose();
});

function startLevelOne(): ReturnType<typeof transportFactory> {
  const workers = transportFactory();
  createBattleHost({
    engine: harness.engine,
    canvas: document.createElement("canvas"),
    root: document.createElement("div"),
    data,
    createTransport: () => workers.create(),
    onError: vi.fn(),
    onOutcome: vi.fn(),
  }).start("level-01", "meridian");
  return workers;
}

describe("the real battle host", () => {
  it("draws a glint tile of the shipped level lighter once the sim reports it partly mined", () => {
    const level = data.levels.get("level-01");
    if (!level) throw new Error("no level-01");
    const tile = levelTerrain(level).terrain.indexOf(GLINT_CODE);
    const workers = startLevelOne();
    const mesh = harness.engine.scenes[0].getMeshByName("terrain");
    const colorOf = (): number[] =>
      Array.from(
        (mesh?.getVerticesData("color") ?? []).slice(
          tile * COLOR_FLOATS_PER_TILE,
          tile * COLOR_FLOATS_PER_TILE + COLOR_SIZE,
        ),
      );
    expect(colorOf()).toEqual(Array.from(TERRAIN_COLORS[GLINT_CODE]));
    workers.created[0].deliver({ ...snapshotOfRows(1, []), glint: Int32Array.of(tile, 1) });
    expect(colorOf()).not.toEqual(Array.from(TERRAIN_COLORS[GLINT_CODE]));
  });
});
