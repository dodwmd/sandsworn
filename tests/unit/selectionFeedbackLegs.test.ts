import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type * as LegPathsModule from "../../src/game/legPaths";
import { buildLegPaths } from "../../src/game/legPaths";
import type { FrameView, Position } from "../../src/game/interp";
import type { HudLegs, SnapshotMessage } from "../../src/game/protocol";
import { mountSelectionFeedback, type SelectionFeedback } from "../../src/game/selectionFeedback";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { groundLeg, legColumns, type LegRow } from "./support/legRows";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";

vi.mock("../../src/game/legPaths", async (original) => {
  const real = await original<typeof LegPathsModule>();
  return { ...real, buildLegPaths: vi.fn(real.buildLegPaths) };
});

const data = loadGameData(rawGameContent);
const engines: NullEngine[] = [];
const FIRST = 1;
const SECOND = 2;
const FOE = 3;
const MATRIX = 16;

const rows: Row[] = [
  { id: FIRST, x: 2, y: 2, owner: 0, kind: EntityKind.unit },
  { id: SECOND, x: 4, y: 4, owner: 0, kind: EntityKind.unit },
  { id: FOE, x: 40.5, y: 41.5, owner: 1, kind: EntityKind.unit },
];

interface Drawn {
  readonly x: number;
  readonly z: number;
}

interface Segment {
  readonly fromX: number;
  readonly fromZ: number;
  readonly toX: number;
  readonly toZ: number;
}

interface ThinStorage {
  readonly _thinInstanceDataStorage: { readonly matrixData: Float32Array };
}

function matrices(mesh: Mesh): Float32Array {
  return (mesh as unknown as ThinStorage)._thinInstanceDataStorage.matrixData;
}

function ringsOf(mesh: Mesh): Drawn[] {
  const data32 = matrices(mesh);
  return Array.from({ length: mesh.thinInstanceCount }, (_, slot) => ({
    x: data32[slot * MATRIX + 12],
    z: data32[slot * MATRIX + 14],
  }));
}

function stripsOf(mesh: Mesh): Segment[] {
  const data32 = matrices(mesh);
  return Array.from({ length: mesh.thinInstanceCount }, (_, slot) => {
    const at = slot * MATRIX;
    const [fromX, fromZ] = [data32[at + 12], data32[at + 14]];
    return { fromX, fromZ, toX: fromX + data32[at], toZ: fromZ + data32[at + 2] };
  });
}

interface Rig {
  readonly scene: Scene;
  readonly selection: SelectionStore;
  readonly feedback: SelectionFeedback;
  readonly rings: () => Mesh;
  readonly strips: () => Mesh;
  readonly step: () => void;
  readonly setLegs: (legs: readonly LegRow[]) => void;
}

function setup(initial: readonly LegRow[], frame?: () => FrameView | undefined): Rig {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);
  const selection = new SelectionStore();
  const snapshotWith = (legs: HudLegs): SnapshotMessage => ({
    ...snapshotOfRows(1, rows),
    hud: { ...EMPTY_HUD, queuedLegs: legs },
  });
  let snapshot = snapshotWith(legColumns(initial));
  const feedback = mountSelectionFeedback({
    scene,
    selection,
    shapeOf: createShapeResolver(data),
    latest: () => snapshot,
    frame: frame ?? (() => undefined),
  });
  const rings = (): Mesh => scene.getMeshByName("leg-markers") as Mesh;
  const strips = (): Mesh => scene.getMeshByName("leg-strips") as Mesh;
  return {
    scene,
    selection,
    feedback,
    rings,
    strips,
    step: () => {
      feedback.step(0.016);
    },
    setLegs: (legs: readonly LegRow[]) => {
      snapshot = snapshotWith(legColumns(legs));
    },
  };
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
  vi.mocked(buildLegPaths).mockClear();
});

const attackOn = (unit: number, target: number): LegRow => ({ unit, x: 0, y: 0, target });

describe("leg markers for the selected units", () => {
  it("rings each waiting leg at its cell centre and strips the path from the unit", () => {
    const { selection, rings, strips, step } = setup([
      groundLeg(FIRST, 10, 11),
      groundLeg(FIRST, 12, 13),
    ]);
    selection.set([FIRST]);
    step();
    expect(ringsOf(rings())).toEqual([
      { x: 10.5, z: 11.5 },
      { x: 12.5, z: 13.5 },
    ]);
    expect(stripsOf(strips())).toEqual([
      { fromX: 2, fromZ: 2, toX: 10.5, toZ: 11.5 },
      { fromX: 10.5, fromZ: 11.5, toX: 12.5, toZ: 13.5 },
    ]);
  });

  it("marks only the selected units' legs and rings a shared cell once", () => {
    const { selection, rings, strips, step } = setup([
      groundLeg(FIRST, 10, 11),
      groundLeg(SECOND, 10, 11),
      groundLeg(SECOND, 20, 21),
    ]);
    selection.set([SECOND]);
    step();
    expect(ringsOf(rings())).toHaveLength(2);
    expect(stripsOf(strips())).toHaveLength(2);
    selection.set([FIRST, SECOND]);
    step();
    expect(ringsOf(rings())).toEqual([
      { x: 10.5, z: 11.5 },
      { x: 20.5, z: 21.5 },
    ]);
    expect(stripsOf(strips())).toHaveLength(3);
  });

  it("draws nothing without a selection and clears when the queue empties", () => {
    const { selection, rings, strips, step, setLegs } = setup([groundLeg(FIRST, 10, 11)]);
    step();
    expect([rings().isVisible, strips().isVisible]).toEqual([false, false]);
    selection.set([FIRST]);
    step();
    expect([rings().isVisible, strips().isVisible]).toEqual([true, true]);
    setLegs([]);
    step();
    expect([rings().isVisible, strips().isVisible]).toEqual([false, false]);
    expect([rings().thinInstanceCount, strips().thinInstanceCount]).toEqual([0, 0]);
  });

  it("does no drawing work while nothing is marked", () => {
    const { selection, rings, step } = setup([groundLeg(FIRST, 10, 11)]);
    selection.set([FIRST]);
    step();
    selection.set([SECOND]);
    step();
    const upload = vi.spyOn(rings(), "thinInstanceBufferUpdated");
    for (let frame = 0; frame < 5; frame++) step();
    expect(upload).not.toHaveBeenCalled();
  });

  it("ends an attack leg on the target's seen position and skips an unseen target", () => {
    const { selection, rings, strips, step } = setup([attackOn(FIRST, FOE), attackOn(FIRST, 99)]);
    selection.set([FIRST]);
    step();
    expect(ringsOf(rings())).toEqual([{ x: 40.5, z: 41.5 }]);
    expect(stripsOf(strips())).toEqual([{ fromX: 2, fromZ: 2, toX: 40.5, toZ: 41.5 }]);
  });

  it("follows the interpolated frame positions of the unit and of an attack target", () => {
    const positions = new Map<number, Position>([
      [FIRST, { x: 2.5, y: 2.5 }],
      [FOE, { x: 41, y: 42 }],
    ]);
    const { selection, rings, strips, step } = setup([attackOn(FIRST, FOE)], () => ({
      positions,
      moving: new Set<number>(),
    }));
    selection.set([FIRST]);
    step();
    expect(ringsOf(rings())).toEqual([{ x: 41, z: 42 }]);
    expect(stripsOf(strips())).toEqual([{ fromX: 2.5, fromZ: 2.5, toX: 41, toZ: 42 }]);
    positions.set(FIRST, { x: 3, y: 3 });
    step();
    expect(stripsOf(strips())).toEqual([{ fromX: 3, fromZ: 3, toX: 41, toZ: 42 }]);
  });

  it("rebuilds the paths only when the snapshot or the selection changes", () => {
    const { selection, step, setLegs } = setup([groundLeg(FIRST, 10, 11)]);
    selection.set([FIRST]);
    for (let frame = 0; frame < 5; frame++) step();
    expect(buildLegPaths).toHaveBeenCalledTimes(1);
    selection.set([FIRST, SECOND]);
    step();
    expect(buildLegPaths).toHaveBeenCalledTimes(2);
    setLegs([groundLeg(FIRST, 1, 1)]);
    step();
    step();
    expect(buildLegPaths).toHaveBeenCalledTimes(3);
  });

  it("removes both meshes when the feedback is disposed", () => {
    const { scene, feedback, selection, step } = setup([groundLeg(FIRST, 10, 11)]);
    selection.set([FIRST]);
    step();
    feedback.dispose();
    expect(scene.getMeshByName("leg-markers")).toBeNull();
    expect(scene.getMeshByName("leg-strips")).toBeNull();
  });
});
