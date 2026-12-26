import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { MAX_FRAME_SECONDS } from "../../src/render/frameClock";
import { bindResize, startRenderLoop } from "../../src/render/loop";
import { createGameScene, type GameScene } from "../../src/render/scene";

const WIDTH = 5;
const HEIGHT = 3;
const engines: NullEngine[] = [];

function fakeClock(times: number[]): () => number {
  return () => times.shift() ?? 0;
}

function makeEngine(): NullEngine {
  const engine = new NullEngine();
  engines.push(engine);
  return engine;
}

function makeGame(): { game: GameScene; engine: NullEngine } {
  if (!("window" in globalThis)) vi.stubGlobal("window", new EventTarget());
  const engine = makeEngine();
  const game = createGameScene({
    engine,
    canvas: new EventTarget() as HTMLCanvasElement,
    width: WIDTH,
    height: HEIGHT,
    terrain: new Uint8Array(WIDTH * HEIGHT),
    slab: new Uint8Array(WIDTH * HEIGHT),
  });
  return { game, engine };
}

function press(win: EventTarget, code: string): void {
  win.dispatchEvent(Object.assign(new Event("keydown"), { code }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const engine of engines.splice(0)) engine.dispose();
});

describe("render loop", () => {
  it("renders frames and reports clock-measured seconds until stopped", () => {
    const { game, engine } = makeGame();
    const onFrame = vi.fn();
    const render = vi.spyOn(game.scene, "render");
    const stop = startRenderLoop(
      engine,
      game.scene,
      { onFrame, onError: vi.fn() },
      fakeClock([1000, 1050, 1300]),
    );
    expect(engine.activeRenderLoops).toHaveLength(1);
    engine.activeRenderLoops[0]?.();
    engine.activeRenderLoops[0]?.();
    engine.activeRenderLoops[0]?.();
    expect(render).toHaveBeenCalledTimes(3);
    expect(onFrame.mock.calls).toEqual([[0], [0.05], [MAX_FRAME_SECONDS]]);
    stop();
    expect(engine.activeRenderLoops).toHaveLength(0);
  });

  it("pans the camera from a held key under a fake clock, and not on the first frame", () => {
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const { game, engine } = makeGame();
    startRenderLoop(
      engine,
      game.scene,
      { onFrame: game.step, onError: vi.fn() },
      fakeClock([0, 50]),
    );
    press(win, "KeyW");
    engine.activeRenderLoops[0]?.();
    expect(game.rts.state.targetZ).toBe(HEIGHT / 2);
    engine.activeRenderLoops[0]?.();
    expect(game.rts.state.targetZ).toBeGreaterThan(HEIGHT / 2);
  });

  it("stop is safe to call twice", () => {
    const { game, engine } = makeGame();
    const stop = startRenderLoop(engine, game.scene, { onFrame: vi.fn(), onError: vi.fn() });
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
