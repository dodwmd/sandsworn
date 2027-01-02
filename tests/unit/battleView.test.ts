// @vitest-environment happy-dom
import { frameOnCell } from "../../src/render/cameraMath";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { SnapshotMessage } from "../../src/game/protocol";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { idleControls, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { COLOR_STRIDE, colorBuffer, translationOf } from "./support/entityLayerHarness";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const WIDTH = 64;
const HEIGHT = 48;
const terrain = {
  width: WIDTH,
  height: HEIGHT,
  terrain: new Uint8Array(WIDTH * HEIGHT),
  slab: new Uint8Array(WIDTH * HEIGHT),
};
const harnesses: EngineHarness[] = [];
const onFrameError = vi.fn();
const listeners = new Set<(snapshot: SnapshotMessage) => void>();
const unsubscribed = vi.fn();
const snapshots = {
  onSnapshot(listener: (snapshot: SnapshotMessage) => void) {
    listeners.add(listener);
    return () => {
      unsubscribed();
      listeners.delete(listener);
    };
  },
};
const focus = { x: 30, y: 20 };
const hooks = {
  onFrameError,
  glintFull: new Int32Array(0),
  focus,
  snapshots,
  shapeOf: shapeByWireKind,
  controls: idleControls(),
};

function deliver(tick: number, rows: readonly Row[]): void {
  for (const listener of listeners) listener(snapshotOfRows(tick, rows));
}

function batch(harness: EngineHarness, name: string): Mesh {
  const found = harness.engine.scenes[0].getMeshByName(name);
  if (!(found instanceof Mesh)) throw new Error(`no batch ${name}`);
  return found;
}

function start(): { harness: EngineHarness; stop: () => void; canvas: HTMLCanvasElement } {
  const harness = engineHarness();
  harnesses.push(harness);
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  return { harness, canvas, stop: startBattleView(harness.engine, canvas, terrain, hooks) };
}

function timedView(): {
  harness: EngineHarness;
  setNow: (ms: number) => void;
  xAt: (ms: number) => number;
} {
  let nowMs = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => nowMs);
  const { harness } = start();
  return {
    harness,
    setNow: (ms) => {
      nowMs = ms;
    },
    xAt: (ms) => {
      nowMs = ms;
      harness.frame();
      return translationOf(batch(harness, "entity-infantry"), 0)[0] ?? Number.NaN;
    },
  };
}

function cameraTargetZ(harness: EngineHarness): number | undefined {
  const camera = harness.engine.scenes[0].activeCamera;
  return camera instanceof ArcRotateCamera ? camera.target.z : undefined;
}

function press(code: string): void {
  window.dispatchEvent(new KeyboardEvent("keydown", { code }));
}

beforeEach(stubCanvasContext);

afterEach(() => {
  vi.restoreAllMocks();
  listeners.clear();
  unsubscribed.mockClear();
  for (const { engine } of harnesses.splice(0)) engine.dispose();
  document.body.replaceChildren();
});

describe("startBattleView", () => {
  it("releases the scene and feed when the controls cannot mount", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const harness = engineHarness();
    harnesses.push(harness);
    expect(() =>
      startBattleView(harness.engine, document.createElement("canvas"), terrain, hooks),
    ).toThrow("no 2d context");
    expect(harness.engine.scenes).toHaveLength(0);
    expect(listeners.size).toBe(0);
  });

  it("creates one scene with the terrain mesh sized to the map and runs the loop", () => {
    const { harness } = start();
    expect(harness.engine.scenes).toHaveLength(1);
    const mesh = harness.engine.scenes[0].getMeshByName("terrain");
    expect(mesh?.getTotalVertices()).toBe(WIDTH * HEIGHT * 4);
    expect(harness.runLoop).toHaveBeenCalledTimes(1);
  });

  it("centres the camera on the focus cell at start", () => {
    const { harness } = start();
    const camera = harness.engine.scenes[0].activeCamera;
    if (!(camera instanceof ArcRotateCamera)) throw new Error("no arc camera");
    const framed = frameOnCell({ width: WIDTH, height: HEIGHT }, focus);
    expect(camera.target.x).toBeCloseTo(framed.targetX, 5);
    expect(camera.target.z).toBeCloseTo(focus.y + 0.5, 5);
    expect(camera.radius).toBe(framed.zoom);
  });

  it("moves the camera when a pan key is held and a frame renders", () => {
    const { harness } = start();
    let ms = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => (ms += 50));
    const before = cameraTargetZ(harness);
    press("KeyW");
    harness.frame();
    harness.frame();
    expect(cameraTargetZ(harness)).not.toBe(before);
  });

  it("stops the loop, disposes the scene and unbinds input on stop", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { harness, stop } = start();
    stop();
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
    expect(harness.engine.scenes).toHaveLength(0);
    const removed = remove.mock.calls.map(([type]) => type);
    expect(removed).toEqual(expect.arrayContaining(["keydown", "keyup", "blur", "mousemove"]));
  });

  it("is safe to stop twice", () => {
    const { harness, stop } = start();
    stop();
    expect(() => {
      stop();
    }).not.toThrow();
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
  });

  it("releases everything when scene creation fails", () => {
    const harness = engineHarness();
    harnesses.push(harness);
    const canvas = document.createElement("canvas");
    const broken = { ...terrain, terrain: new Uint8Array(1) };
    expect(() => startBattleView(harness.engine, canvas, broken, hooks)).toThrow();
    expect(harness.engine.scenes).toHaveLength(0);
    expect(harness.runLoop).not.toHaveBeenCalled();
  });

  it("disposes the scene when the render loop cannot start", () => {
    const harness = engineHarness();
    harnesses.push(harness);
    harness.runLoop.mockImplementation(() => {
      throw new Error("loop failed");
    });
    const canvas = document.createElement("canvas");
    const own = { ...hooks, controls: idleControls() };
    expect(() => startBattleView(harness.engine, canvas, terrain, own)).toThrow("loop failed");
    expect(harness.engine.scenes).toHaveLength(0);
    expect(own.controls.root.children).toHaveLength(0);
  });

  it("draws a delivered snapshot through the entity layer with wire owners mapped", () => {
    const { harness } = start();
    deliver(1, [
      { id: 1, x: 2, y: 3, owner: 0, kind: 1 },
      { id: 2, x: 4, y: 3, owner: 255, kind: 1 },
    ]);
    harness.frame();
    const standing = batch(harness, "entity-infantry-idle");
    expect(standing.thinInstanceCount).toBe(2);
    const neutral = Array.from(colorBuffer(standing).slice(COLOR_STRIDE, COLOR_STRIDE + 3));
    expect(neutral).toEqual([0.6, 0.6, 0.6].map((v) => Math.fround(v)));
  });

  it("draws entities that moved between snapshots in the walking infantry batch", () => {
    const { harness } = start();
    deliver(1, [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 5, y: 5 },
    ]);
    harness.frame();
    deliver(2, [
      { id: 1, x: 1, y: 0 },
      { id: 2, x: 5, y: 5 },
    ]);
    harness.frame();
    expect(batch(harness, "entity-infantry").thinInstanceCount).toBe(1);
    expect(batch(harness, "entity-infantry-idle").thinInstanceCount).toBe(1);
  });

  it("times interpolation by real arrival time in seconds", () => {
    const { setNow, xAt } = timedView();
    deliver(1, [{ id: 1, x: 0, y: 0 }]);
    setNow(1100);
    deliver(2, [{ id: 1, x: 10, y: 0 }]);
    const start0 = xAt(1100);
    const halfway = xAt(1150);
    const end = xAt(1200);
    expect(end).toBeGreaterThan(start0);
    expect(halfway - start0).toBeCloseTo((end - start0) / 2, 4);
  });

  it("caps the interpolation at 200 ms after arrivals a second apart, which fixes the clock unit", () => {
    const { setNow, xAt } = timedView();
    deliver(1, [{ id: 1, x: 0, y: 0 }]);
    setNow(2000);
    deliver(2, [{ id: 1, x: 10, y: 0 }]);
    const start0 = xAt(2000);
    const afterHalfCap = xAt(2100);
    const afterCap = xAt(2200);
    const later = xAt(2400);
    expect(afterHalfCap - start0).toBeCloseTo((afterCap - start0) / 2, 4);
    expect(afterCap).toBeGreaterThan(start0);
    expect(afterCap).toBeCloseTo(later, 4);
  });

  it("draws nothing before the first snapshot", () => {
    const { harness } = start();
    harness.frame();
    expect(harness.engine.scenes[0].getMeshByName("entity-infantry")).toBeNull();
  });

  it("subscribes the feed, the slab view, the glint view, the fire view, the unit watch and the under-attack view once and unsubscribes all on stop", () => {
    const { stop } = start();
    expect(listeners.size).toBe(6);
    stop();
    stop();
    expect(listeners.size).toBe(0);
    expect(unsubscribed).toHaveBeenCalledTimes(6);
  });

  it("redraws the terrain colours when a slab is placed during play", () => {
    const harness = engineHarness();
    harnesses.push(harness);
    const own = { ...terrain, slab: new Uint8Array(WIDTH * HEIGHT) };
    document.body.append(document.createElement("canvas"));
    startBattleView(harness.engine, document.createElement("canvas"), own, hooks);
    const mesh = harness.engine.scenes[0].getMeshByName("terrain");
    const before = [...(mesh?.getVerticesData("color") ?? [])];
    for (const listener of listeners) {
      listener({
        ...snapshotOfRows(1, []),
        events: [{ type: "slabPlaced", player: 0, x: 1, y: 1 }],
      });
    }
    expect([...(mesh?.getVerticesData("color") ?? [])]).not.toEqual(before);
    expect(own.slab[1 * WIDTH + 1]).toBe(1);
  });

  it("unsubscribes when the render loop cannot start", () => {
    const harness = engineHarness();
    harnesses.push(harness);
    harness.runLoop.mockImplementation(() => {
      throw new Error("loop failed");
    });
    expect(() =>
      startBattleView(harness.engine, document.createElement("canvas"), terrain, hooks),
    ).toThrow("loop failed");
    expect(listeners.size).toBe(0);
  });
});

describe("startBattleView fog layer", () => {
  function fogAlphas(update: { mock: { calls: unknown[][] } }): number[] {
    const uploaded = update.mock.calls.at(-1)?.[0] as Uint8ClampedArray;
    return Array.from(uploaded).filter((_, i) => i % 4 === 3);
  }

  it("covers the whole non-square map and feeds the snapshot vis to its texture", () => {
    const update = vi.spyOn(RawTexture.prototype, "update");
    const { harness } = start();
    const box = harness.engine.scenes[0].getMeshByName("fog")?.getBoundingInfo().boundingBox;
    expect([box?.maximum.x, box?.maximum.z]).toEqual([WIDTH, HEIGHT]);
    const vis = new Uint8Array(WIDTH * HEIGHT);
    vis[WIDTH - 1] = 2;
    for (const listener of listeners) listener({ ...snapshotOfRows(1, []), vis });
    harness.frame();
    const alphas = fogAlphas(update);
    expect(alphas).toHaveLength(WIDTH * HEIGHT);
    expect(alphas.indexOf(0)).toBe(WIDTH - 1);
  });

  it("releases the scene and the feed when the fog layer cannot be built", () => {
    vi.spyOn(RawTexture, "CreateRGBATexture").mockImplementation(() => {
      throw new Error("no texture");
    });
    const harness = engineHarness();
    harnesses.push(harness);
    expect(() =>
      startBattleView(harness.engine, document.createElement("canvas"), terrain, hooks),
    ).toThrow("no texture");
    expect(listeners.size).toBe(0);
    expect(harness.engine.scenes).toHaveLength(0);
  });
});
