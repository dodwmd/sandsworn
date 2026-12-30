import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountSelectionFeedback } from "../../src/game/selectionFeedback";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { defIndexOf } from "./support/defIndex";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const BARRACKS = defIndexOf(data, "barracks");
const STRUCTURE_ID = 30;
const engines: NullEngine[] = [];

function setup(selected: readonly number[]): {
  scene: Scene;
  selection: SelectionStore;
  feedback: ReturnType<typeof mountSelectionFeedback>;
} {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);
  const selection = new SelectionStore();
  if (selected.length === 1) selection.setStructure(selected[0]);
  else selection.set(selected);
  const snapshot = snapshotOfRows(1, [
    { id: STRUCTURE_ID, x: 20, y: 30, owner: 0, def: BARRACKS, kind: EntityKind.structure },
  ]);
  const feedback = mountSelectionFeedback({
    scene,
    selection,
    shapeOf: createShapeResolver(data),
    latest: () => snapshot,
    frame: () => undefined,
  });
  return { scene, selection, feedback };
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

const frameOf = (scene: Scene): Mesh | null =>
  scene.getMeshByName("structure-selection") as Mesh | null;

describe("selection feedback for a structure", () => {
  it("frames the selected structure and draws no unit ring", () => {
    const { scene, feedback } = setup([STRUCTURE_ID]);
    feedback.step(0.016);
    expect(frameOf(scene)?.isVisible).toBe(true);
    expect((scene.getMeshByName("selection-rings") as Mesh).thinInstanceCount).toBe(0);
  });

  it("frames nothing for an empty selection", () => {
    const { scene, feedback } = setup([]);
    feedback.step(0.016);
    expect(frameOf(scene)?.isVisible).toBe(false);
  });

  it("draws no frame for a unit selection that happens to name a structure id", () => {
    const { scene, selection, feedback } = setup([]);
    selection.set([STRUCTURE_ID]);
    feedback.step(0.016);
    expect(frameOf(scene)?.isVisible).toBe(false);
  });

  it("removes its frame when disposed", () => {
    const { scene, feedback } = setup([STRUCTURE_ID]);
    feedback.dispose();
    expect(frameOf(scene)).toBeNull();
  });
});
