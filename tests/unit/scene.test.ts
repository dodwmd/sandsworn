import { afterEach, describe, expect, it, vi } from "vitest";
import type * as TerrainModule from "../../src/render/terrain";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { createGameScene, type GameScene, type GameSceneOptions } from "../../src/render/scene";
import { bindResize, startRenderLoop } from "../../src/render/loop";
import { SLAB_COLOR } from "../../src/render/terrainData";

const terrainFault = vi.hoisted(() => ({ active: false, thrown: undefined as Error | undefined }));

vi.mock("../../src/render/terrain", async (importOriginal) => {
  const actual = await importOriginal<typeof TerrainModule>();
  return {
    ...actual,
    createTerrainMesh: (...args: Parameters<typeof actual.createTerrainMesh>) => {
      if (terrainFault.active) {
        terrainFault.thrown = new Error("terrain failed");
        throw terrainFault.thrown;
      }
      return actual.createTerrainMesh(...args);
    },
  };
});

const WIDTH = 5;
const HEIGHT = 3;
const TILES = WIDTH * HEIGHT;
const FLOATS_PER_TILE_COLOR = 16;
const engines: NullEngine[] = [];

function makeEngine(): NullEngine {
  const engine = new NullEngine();
  engines.push(engine);
  return engine;
}

function fakeCanvas(): HTMLCanvasElement {
  return new EventTarget() as HTMLCanvasElement;
}

function optionsFor(
  engine: NullEngine,
  overrides: Partial<GameSceneOptions> = {},
): GameSceneOptions {
  return {
    engine,
    canvas: fakeCanvas(),
    width: WIDTH,
    height: HEIGHT,
    terrain: new Uint8Array(TILES),
    slab: new Uint8Array(TILES),
    ...overrides,
  };
}

function makeGame(): { game: GameScene; engine: NullEngine } {
  if (!("window" in globalThis)) vi.stubGlobal("window", new EventTarget());
  const engine = makeEngine();
  return { game: createGameScene(optionsFor(engine)), engine };
}

function press(win: EventTarget, code: string): void {
  win.dispatchEvent(Object.assign(new Event("keydown"), { code }));
}

type ListenerPair = readonly [string, unknown];

function recordListeners(target: EventTarget): { added: ListenerPair[]; removed: ListenerPair[] } {
  const added: ListenerPair[] = [];
  const removed: ListenerPair[] = [];
  const addOriginal = target.addEventListener.bind(target);
  const removeOriginal = target.removeEventListener.bind(target);
  vi.spyOn(target, "addEventListener").mockImplementation((type, handler, options) => {
    added.push([type, handler]);
    addOriginal(type, handler, options);
  });
  vi.spyOn(target, "removeEventListener").mockImplementation((type, handler, options) => {
    removed.push([type, handler]);
    removeOriginal(type, handler, options);
  });
  return { added, removed };
}

function expectEveryAddedWasRemoved(record: {
  added: ListenerPair[];
  removed: ListenerPair[];
}): void {
  expect(record.added.length).toBeGreaterThan(0);
  for (const [type, handler] of record.added) {
    expect(record.removed.some(([t, h]) => t === type && h === handler)).toBe(true);
  }
}

afterEach(() => {
  terrainFault.active = false;
  vi.unstubAllGlobals();
  engines.splice(0).forEach((e) => {
    e.dispose();
  });
});

describe("game scene", () => {
  it("builds a terrain mesh with four vertices per tile on a non-square map", () => {
    const { game } = makeGame();
    expect(game.terrain.getTotalVertices()).toBe(TILES * 4);
    expect(game.scene.meshes).toContain(game.terrain);
  });

  it("uses the RTS camera bounded by the map extent", () => {
    const { game } = makeGame();
    expect(game.rts.bounds).toEqual({ width: WIDTH, height: HEIGHT });
    expect(game.rts.state.targetX).toBe(WIDTH / 2);
    expect(game.rts.state.targetZ).toBe(HEIGHT / 2);
    expect(game.camera).toBe(game.rts.camera);
    expect(game.scene.activeCamera).toBe(game.camera);
  });

  it("adds a hemispheric light", () => {
    const { game } = makeGame();
    expect(game.scene.lights.map((l) => l.getClassName())).toEqual(["HemisphericLight"]);
  });

  it("exposes the sun light, which belongs to the scene and is disposed with it", () => {
    const { game } = makeGame();
    expect(game.scene.lights).toEqual([game.light]);
    expect(game.light.direction.asArray()).toEqual([0.3, 1, 0.2]);
    expect(game.light.intensity).toBe(1);
    game.dispose();
    expect(game.light.isDisposed()).toBe(true);
  });

  it("changes colours in place through setSlabs", () => {
    const { game } = makeGame();
    const before = game.terrain.getVertexBuffer(VertexBuffer.ColorKind);
    const slab = new Uint8Array(TILES);
    slab[WIDTH + 2] = 1;
    game.setSlabs(new Uint8Array(TILES), slab);
    expect(game.terrain.getVertexBuffer(VertexBuffer.ColorKind)).toBe(before);
    const colors = game.terrain.getVerticesData(VertexBuffer.ColorKind) ?? [];
    const first = (WIDTH + 2) * FLOATS_PER_TILE_COLOR;
    expect(Array.from(colors.slice(first, first + 4))).toEqual(Array.from(SLAB_COLOR));
    expect(colors[first - FLOATS_PER_TILE_COLOR]).not.toBe(SLAB_COLOR[0]);
  });

  it("rejects a terrain array that does not match the mesh", () => {
    const { game } = makeGame();
    expect(() => {
      game.setSlabs(new Uint8Array(2), new Uint8Array(2));
    }).toThrow(RangeError);
  });

  it("moves the camera from window input while alive", () => {
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const { game, engine } = makeGame();
    vi.spyOn(engine, "getDeltaTime").mockReturnValue(100);
    press(win, "KeyW");
    game.scene.render();
    expect(game.rts.state.targetZ).toBeGreaterThan(HEIGHT / 2);
  });

  it("removes every listener it added to window and canvas on dispose", () => {
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const canvas = fakeCanvas();
    const windowRecord = recordListeners(win);
    const canvasRecord = recordListeners(canvas);
    const game = createGameScene(optionsFor(makeEngine(), { canvas }));
    expect(game.scene.onBeforeRenderObservable.observers.length).toBeGreaterThan(0);
    game.dispose();
    expectEveryAddedWasRemoved(windowRecord);
    expectEveryAddedWasRemoved(canvasRecord);
    expect(canvasRecord.added.map(([type]) => type)).toContain("wheel");
    expect(game.scene.onBeforeRenderObservable.observers).toHaveLength(0);
  });

  it("disposes the scene and mesh, keeps the engine, and is idempotent", () => {
    const { game, engine } = makeGame();
    game.dispose();
    expect(game.scene.isDisposed).toBe(true);
    expect(game.terrain.isDisposed()).toBe(true);
    expect(engine.scenes).not.toContain(game.scene);
    expect(engine.isDisposed).toBe(false);
    expect(() => {
      game.dispose();
    }).not.toThrow();
  });

  it("unbinds input only once across repeated dispose", () => {
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const remove = vi.spyOn(win, "removeEventListener");
    const { game } = makeGame();
    game.dispose();
    const calls = remove.mock.calls.length;
    game.dispose();
    expect(remove.mock.calls).toHaveLength(calls);
  });

  it.each([
    ["zero width", 0, 3],
    ["negative height", 4, -1],
    ["fractional width", 2.5, 2],
    ["infinite width", Number.POSITIVE_INFINITY, 2],
  ])("throws on invalid size: %s", (_name, width, height) => {
    const engine = makeEngine();
    const options = optionsFor(engine, {
      width,
      height,
      terrain: new Uint8Array(0),
      slab: new Uint8Array(0),
    });
    expect(() => createGameScene(options)).toThrow(RangeError);
    expect(engine.scenes).toHaveLength(0);
  });

  it("throws a clear error from setSlabs after dispose", () => {
    const { game } = makeGame();
    game.dispose();
    expect(() => {
      game.setSlabs(new Uint8Array(TILES), new Uint8Array(TILES));
    }).toThrow("scene disposed");
  });

  it("leaves no scene behind when input binding fails without a window", () => {
    vi.stubGlobal("window", undefined);
    const engine = makeEngine();
    expect(() => createGameScene(optionsFor(engine))).toThrow();
    expect(engine.scenes).toHaveLength(0);
  });

  it("leaves no scene behind and rethrows when terrain creation fails", () => {
    vi.stubGlobal("window", new EventTarget());
    terrainFault.active = true;
    const engine = makeEngine();
    expect(() => createGameScene(optionsFor(engine))).toThrow("terrain failed");
    expect(engine.scenes).toHaveLength(0);
  });

  it("rethrows the original error when scene cleanup also throws", () => {
    vi.stubGlobal("window", new EventTarget());
    terrainFault.active = true;
    const engine = makeEngine();
    const dispose = vi.spyOn(Scene.prototype, "dispose").mockImplementation(() => {
      throw new Error("dispose failed");
    });
    try {
      let caught: unknown;
      try {
        createGameScene(optionsFor(engine));
      } catch (error) {
        caught = error;
      }
      expect(caught).toBe(terrainFault.thrown);
      expect(caught).toHaveProperty("message", "terrain failed");
      expect(dispose).toHaveBeenCalledTimes(1);
    } finally {
      dispose.mockRestore();
      engine.scenes.slice().forEach((scene) => {
        scene.dispose();
      });
    }
  });

  it("throws when arrays do not match the size without leaking a scene", () => {
    const engine = makeEngine();
    const options = optionsFor(engine, {
      width: 4,
      height: 4,
      terrain: new Uint8Array(3),
      slab: new Uint8Array(16),
    });
    expect(() => createGameScene(options)).toThrow(RangeError);
    expect(engine.scenes).toHaveLength(0);
  });
});

describe("render loop", () => {
  it("renders frames and reports each one until stopped", () => {
    const { game, engine } = makeGame();
    const onFrame = vi.fn();
    vi.spyOn(engine, "getDeltaTime").mockReturnValue(250);
    const render = vi.spyOn(game.scene, "render");
    const stop = startRenderLoop(engine, game.scene, onFrame, vi.fn());
    expect(engine.activeRenderLoops).toHaveLength(1);
    engine.activeRenderLoops[0]?.();
    engine.activeRenderLoops[0]?.();
    expect(onFrame).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(2);
    expect(onFrame).toHaveBeenLastCalledWith(0.25);
    stop();
    expect(engine.activeRenderLoops).toHaveLength(0);
  });

  it("stop is safe to call twice", () => {
    const { game, engine } = makeGame();
    const stop = startRenderLoop(engine, game.scene, vi.fn(), vi.fn());
    stop();
    expect(() => {
      stop();
    }).not.toThrow();
    expect(engine.activeRenderLoops).toHaveLength(0);
  });

  it("resizes the engine on target resize until unbound, without a window", () => {
    vi.stubGlobal("window", undefined);
    const target = new EventTarget();
    const engine = makeEngine();
    const resize = vi.spyOn(engine, "resize");
    const unbind = bindResize(engine, target);
    target.dispatchEvent(new Event("resize"));
    expect(resize).toHaveBeenCalledTimes(1);
    unbind();
    target.dispatchEvent(new Event("resize"));
    expect(resize).toHaveBeenCalledTimes(1);
  });

  it("defaults the resize target to window", () => {
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const engine = makeEngine();
    const resize = vi.spyOn(engine, "resize");
    bindResize(engine);
    win.dispatchEvent(new Event("resize"));
    expect(resize).toHaveBeenCalledTimes(1);
  });
});
