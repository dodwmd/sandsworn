// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { defsInIndexOrder, EntityKind } from "../../src/sim/defs";
import { idleControls, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { translationOf } from "./support/entityLayerHarness";
import { snapshotOfRows } from "./support/snapshotFixtures";

type Listener = (snapshot: SnapshotMessage) => void;

const data = loadGameData(rawGameContent);
const ordered = defsInIndexOrder(data.structures, data.units);
const indexOf = (id: string): number => ordered.findIndex((entry) => entry.def.id === id);
const harnesses: EngineHarness[] = [];
const terrain = { width: 20, height: 20, terrain: new Uint8Array(400), slab: new Uint8Array(400) };

function batches(harness: EngineHarness): Mesh[] {
  return harness.engine.scenes[0].meshes.filter(
    (m): m is Mesh => m instanceof Mesh && m.name.startsWith("entity-"),
  );
}

function startView(onFrameError: () => void): { harness: EngineHarness; deliver: Listener } {
  const harness = engineHarness();
  harnesses.push(harness);
  const listeners: Listener[] = [];
  const snapshots = {
    onSnapshot(listener: Listener) {
      listeners.push(listener);
      return () => undefined;
    },
  };
  startBattleView(harness.engine, document.createElement("canvas"), terrain, {
    onFrameError,
    focus: { x: 0, y: 0 },
    snapshots,
    shapeOf: createShapeResolver(data),
    controls: idleControls(),
  });
  return {
    harness,
    deliver: (snapshot) => {
      for (const listener of listeners) listener(snapshot);
    },
  };
}

beforeEach(stubCanvasContext);

afterEach(() => {
  for (const { engine } of harnesses.splice(0)) engine.dispose();
});

describe("battle view per-def meshes", () => {
  it("draws a tank, a factory and a refinery by their own defs and footprints", () => {
    const { harness, deliver } = startView(vi.fn());
    deliver(
      snapshotOfRows(1, [
        { id: 1, x: 2, y: 3, def: indexOf("medium-tank"), kind: EntityKind.unit },
        { id: 2, x: 6, y: 4, def: indexOf("factory"), kind: EntityKind.structure },
        { id: 3, x: 10, y: 9, def: indexOf("refinery"), kind: EntityKind.structure },
      ]),
    );
    harness.frame();
    const names = batches(harness).map((m) => m.name);
    names.sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(["entity-factory-3x2", "entity-refinery-3x2", "entity-tank"]);
    const factory = batches(harness).find((m) => m.name === "entity-factory-3x2");
    if (!factory) throw new Error("no factory batch");
    expect(translationOf(factory, 0)).toEqual([7.5, 0, 5]);
  });

  it("rejects a snapshot whose def index is outside the registry", () => {
    const onFrameError = vi.fn();
    const { harness, deliver } = startView(onFrameError);
    deliver(snapshotOfRows(1, [{ id: 1, x: 0, y: 0, def: ordered.length, kind: EntityKind.unit }]));
    harness.frame();
    expect(onFrameError).toHaveBeenCalled();
  });
});
