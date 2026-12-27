// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { defsInIndexOrder, EntityKind } from "../../src/sim/defs";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { translationOf } from "./support/entityLayerHarness";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const ordered = defsInIndexOrder(data.structures, data.units);
const indexOf = (id: string): number => ordered.findIndex((entry) => entry.def.id === id);
const harnesses: EngineHarness[] = [];
const terrain = { width: 20, height: 20, terrain: new Uint8Array(400), slab: new Uint8Array(400) };

function meshNames(harness: EngineHarness): string[] {
  return harness.engine.scenes[0].meshes.filter((m) => m instanceof Mesh).map((m) => m.name);
}

function drawn(rows: Parameters<typeof snapshotOfRows>[1]): EngineHarness {
  const harness = engineHarness();
  harnesses.push(harness);
  let deliver: (snapshot: SnapshotMessage) => void = () => undefined;
  const snapshots = {
    onSnapshot(listener: (snapshot: SnapshotMessage) => void) {
      deliver = listener;
      return () => undefined;
    },
  };
  startBattleView(harness.engine, document.createElement("canvas"), terrain, {
    onFrameError: vi.fn(),
    snapshots,
    shapeOf: createShapeResolver(data),
  });
  deliver(snapshotOfRows(1, rows));
  harness.frame();
  return harness;
}

afterEach(() => {
  for (const { engine } of harnesses.splice(0)) engine.dispose();
});

describe("battle view per-def meshes", () => {
  it("draws a tank, a factory and a refinery by their own defs and footprints", () => {
    const harness = drawn([
      { id: 1, x: 2, y: 3, def: indexOf("medium-tank"), kind: EntityKind.unit },
      { id: 2, x: 6, y: 4, def: indexOf("factory"), kind: EntityKind.structure },
      { id: 3, x: 10, y: 9, def: indexOf("refinery"), kind: EntityKind.structure },
    ]);
    expect(meshNames(harness).sort()).toEqual([
      "entity-factory-3x2",
      "entity-refinery-3x2",
      "entity-tank",
    ]);
    const factory = harness.engine.scenes[0].getMeshByName("entity-factory-3x2");
    if (!(factory instanceof Mesh)) throw new Error("no factory batch");
    expect(translationOf(factory, 0)).toEqual([7.5, 0, 5]);
  });

  it("rejects a snapshot whose def index is outside the registry", () => {
    const onFrameError = vi.fn();
    const harness = engineHarness();
    harnesses.push(harness);
    let deliver: (snapshot: SnapshotMessage) => void = () => undefined;
    startBattleView(harness.engine, document.createElement("canvas"), terrain, {
      onFrameError,
      snapshots: {
        onSnapshot(listener) {
          deliver = listener;
          return () => undefined;
        },
      },
      shapeOf: createShapeResolver(data),
    });
    deliver(snapshotOfRows(1, [{ id: 1, x: 0, y: 0, def: ordered.length, kind: EntityKind.unit }]));
    harness.frame();
    expect(onFrameError).toHaveBeenCalled();
  });
});
