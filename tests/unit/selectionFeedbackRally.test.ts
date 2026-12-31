import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { SnapshotMessage } from "../../src/game/protocol";
import { mountSelectionFeedback } from "../../src/game/selectionFeedback";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { defIndexOf } from "./support/defIndex";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const BARRACKS = defIndexOf(data, "barracks");
const OWN_BARRACKS = 30;
const OTHER_BARRACKS = 31;
const ENEMY_BARRACKS = 32;
const engines: NullEngine[] = [];

const rows: Row[] = [
  { id: OWN_BARRACKS, x: 20, y: 30, owner: 0, def: BARRACKS, kind: EntityKind.structure },
  { id: OTHER_BARRACKS, x: 40, y: 30, owner: 0, def: BARRACKS, kind: EntityKind.structure },
  { id: ENEMY_BARRACKS, x: 60, y: 30, owner: 1, def: BARRACKS, kind: EntityKind.structure },
];

function setup(rallies: SnapshotMessage["hud"]["rallies"]): {
  scene: Scene;
  selection: SelectionStore;
  step: () => void;
} {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);
  const selection = new SelectionStore();
  const snapshot = { ...snapshotOfRows(1, rows), hud: { ...EMPTY_HUD, rallies } };
  const feedback = mountSelectionFeedback({
    scene,
    selection,
    shapeOf: createShapeResolver(data),
    latest: () => snapshot,
    frame: () => undefined,
  });
  return {
    scene,
    selection,
    step: () => {
      feedback.step(0.016);
    },
  };
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

const flagOf = (scene: Scene): Mesh => scene.getMeshByName("rally-marker") as Mesh;
const rallies = [
  { producer: OWN_BARRACKS, x: 12, y: 9 },
  { producer: OTHER_BARRACKS, x: 3, y: 4 },
  { producer: ENEMY_BARRACKS, x: 50, y: 50 },
];

describe("rally flag for the selected producer", () => {
  it("stands at the selected producer's rally cell", () => {
    const { scene, selection, step } = setup(rallies);
    selection.setStructure(OWN_BARRACKS);
    step();
    const [matrix] = flagOf(scene).thinInstanceGetWorldMatrices();
    expect([flagOf(scene).isVisible, matrix.m[12], matrix.m[14]]).toEqual([true, 12.5, 9.5]);
  });

  it("follows the selection to another producer and away again", () => {
    const { scene, selection, step } = setup(rallies);
    selection.setStructure(OWN_BARRACKS);
    step();
    selection.setStructure(OTHER_BARRACKS);
    step();
    expect(flagOf(scene).thinInstanceGetWorldMatrices()[0].m[12]).toBe(3.5);
    selection.set([]);
    step();
    expect(flagOf(scene).isVisible).toBe(false);
  });

  it("draws no flag for a producer without a rally or for a unit selection", () => {
    const { scene, selection, step } = setup([rallies[1]]);
    selection.setStructure(OWN_BARRACKS);
    step();
    expect(flagOf(scene).isVisible).toBe(false);
    selection.set([OTHER_BARRACKS]);
    step();
    expect(flagOf(scene).isVisible).toBe(false);
  });

  it("draws no flag for an enemy structure even when the hud names it", () => {
    const { scene, selection, step } = setup(rallies);
    selection.setStructure(ENEMY_BARRACKS);
    step();
    expect(flagOf(scene).isVisible).toBe(false);
  });
});
