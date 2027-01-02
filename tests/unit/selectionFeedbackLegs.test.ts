import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { HudLeg, SnapshotMessage } from "../../src/game/protocol";
import { mountSelectionFeedback } from "../../src/game/selectionFeedback";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { EntityKind } from "../../src/sim/defs";
import { Order } from "../../src/sim/orderState";
import { SelectionStore } from "../../src/ui/selectionStore";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const engines: NullEngine[] = [];
const FIRST = 1;
const SECOND = 2;
const FOE = 3;

const rows: Row[] = [
  { id: FIRST, x: 2, y: 2, owner: 0, kind: EntityKind.unit },
  { id: SECOND, x: 4, y: 4, owner: 0, kind: EntityKind.unit },
  { id: FOE, x: 40.5, y: 41.5, owner: 1, kind: EntityKind.unit },
];

const ground = (unit: number, x: number, y: number): HudLeg => ({
  unit,
  order: Order.Move,
  x,
  y,
  target: -1,
});

function setup(initial: readonly HudLeg[]): {
  selection: SelectionStore;
  points: () => { x: number; z: number }[];
  visible: () => boolean;
  step: () => void;
  setLegs: (legs: readonly HudLeg[]) => void;
} {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);
  const selection = new SelectionStore();
  let snapshot: SnapshotMessage = snapshotOfRows(1, rows);
  const withLegs = (legs: readonly HudLeg[]): SnapshotMessage => ({
    ...snapshotOfRows(1, rows),
    hud: { ...EMPTY_HUD, queuedLegs: legs },
  });
  snapshot = withLegs(initial);
  const feedback = mountSelectionFeedback({
    scene,
    selection,
    shapeOf: createShapeResolver(data),
    latest: () => snapshot,
    frame: () => undefined,
  });
  const mesh = (): Mesh => scene.getMeshByName("leg-markers") as Mesh;
  return {
    selection,
    points: () =>
      mesh()
        .thinInstanceGetWorldMatrices()
        .map((m) => ({ x: m.m[12], z: m.m[14] })),
    visible: () => mesh().isVisible,
    step: () => {
      feedback.step(0.016);
    },
    setLegs: (legs) => {
      snapshot = withLegs(legs);
    },
  };
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

describe("leg markers for the selected units", () => {
  it("marks each waiting leg of a selected unit at its cell centre", () => {
    const { selection, points, step } = setup([ground(FIRST, 10, 11), ground(FIRST, 12, 13)]);
    selection.set([FIRST]);
    step();
    expect(points()).toEqual([
      { x: 10.5, z: 11.5 },
      { x: 12.5, z: 13.5 },
    ]);
  });

  it("marks only the selected units' legs and only once per shared cell", () => {
    const { selection, points, step } = setup([
      ground(FIRST, 10, 11),
      ground(SECOND, 10, 11),
      ground(SECOND, 20, 21),
    ]);
    selection.set([SECOND]);
    step();
    expect(points()).toHaveLength(2);
    selection.set([FIRST, SECOND]);
    step();
    expect(points()).toHaveLength(2);
  });

  it("draws nothing without a selection, and clears when the queue empties", () => {
    const { selection, visible, step, setLegs } = setup([ground(FIRST, 10, 11)]);
    step();
    expect(visible()).toBe(false);
    selection.set([FIRST]);
    step();
    expect(visible()).toBe(true);
    setLegs([]);
    step();
    expect(visible()).toBe(false);
  });

  it("marks an attack leg at the target's seen position and skips an unseen target", () => {
    const attack = { unit: FIRST, order: Order.Attack, x: 0, y: 0, target: FOE };
    const unseen = { unit: FIRST, order: Order.Attack, x: 0, y: 0, target: 99 };
    const { selection, points, step } = setup([attack, unseen]);
    selection.set([FIRST]);
    step();
    expect(points()).toEqual([{ x: 40.5, z: 41.5 }]);
  });
});
