import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import {
  EDGE_PAN_MARGIN,
  PAN_SPEED_PER_ZOOM,
  applyZoom,
  edgePanInput,
} from "../../src/render/cameraMath";
import { bindCameraInput, createRtsCamera } from "../../src/render/camera";

const bounds = { width: 64, height: 48 };

describe("edgePanInput", () => {
  const view = { width: 800, height: 600 };
  const m = EDGE_PAN_MARGIN;
  const at = (x: number, y: number): object => edgePanInput({ x, y }, view);
  it("is zero with no pointer", () => {
    expect(edgePanInput(null, view)).toEqual({ right: 0, forward: 0 });
  });
  it("is zero in the middle of the canvas", () => {
    expect(at(400, 300)).toEqual({ right: 0, forward: 0 });
  });
  it("pans left, right, forward and back at each edge", () => {
    expect(at(0, 300)).toEqual({ right: -1, forward: 0 });
    expect(at(799, 300)).toEqual({ right: 1, forward: 0 });
    expect(at(400, 0)).toEqual({ right: 0, forward: 1 });
    expect(at(400, 599)).toEqual({ right: 0, forward: -1 });
  });
  it("treats the band boundary as outside on the near side", () => {
    expect(at(m - 1, 300)).toEqual({ right: -1, forward: 0 });
    expect(at(m, 300)).toEqual({ right: 0, forward: 0 });
    expect(at(400, m - 1)).toEqual({ right: 0, forward: 1 });
    expect(at(400, m)).toEqual({ right: 0, forward: 0 });
  });
  it("treats the band boundary as outside on the far side", () => {
    expect(at(800 - m + 1, 300)).toEqual({ right: 1, forward: 0 });
    expect(at(800 - m, 300)).toEqual({ right: 0, forward: 0 });
    expect(at(400, 600 - m + 1)).toEqual({ right: 0, forward: -1 });
    expect(at(400, 600 - m)).toEqual({ right: 0, forward: 0 });
  });
  it("combines both axes in the corners", () => {
    expect(at(0, 0)).toEqual({ right: -1, forward: 1 });
    expect(at(799, 0)).toEqual({ right: 1, forward: 1 });
    expect(at(0, 599)).toEqual({ right: -1, forward: -1 });
    expect(at(799, 599)).toEqual({ right: 1, forward: -1 });
  });
  it("uses each axis against its own dimension", () => {
    expect(at(400, 599 - m)).toEqual({ right: 0, forward: 0 });
    expect(at(700, 300)).toEqual({ right: 0, forward: 0 });
  });
});

describe("edge panning input binding", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const fire = (target: EventTarget, type: string, props: object): void => {
    target.dispatchEvent(Object.assign(new Event(type), props));
  };
  const setup = (): {
    win: EventTarget;
    canvas: HTMLCanvasElement;
    scene: Scene;
    rts: ReturnType<typeof createRtsCamera>;
    unbind: () => void;
  } => {
    const win = new EventTarget();
    vi.stubGlobal("window", win);
    const canvas = Object.assign(new EventTarget(), {
      clientWidth: 800,
      clientHeight: 600,
    }) as unknown as HTMLCanvasElement;
    const engine = new NullEngine();
    vi.spyOn(engine, "getDeltaTime").mockReturnValue(100);
    const scene = new Scene(engine);
    const rts = createRtsCamera(scene, bounds);
    return { win, canvas, scene, rts, unbind: bindCameraInput(rts, canvas) };
  };
  const move = (target: EventTarget, x: number, y: number): void => {
    fire(target, "mousemove", { offsetX: x, offsetY: y, movementX: 0, movementY: 0 });
  };
  it("pans at key speed for a frame with the pointer in a band", () => {
    const { canvas, scene, rts } = setup();
    const { targetX, targetZ, zoom } = rts.state;
    move(canvas, 799, 300);
    scene.render();
    expect(rts.state.targetX - targetX).toBeCloseTo(PAN_SPEED_PER_ZOOM * zoom * 0.1);
    expect(rts.state.targetZ).toBe(targetZ);
  });
  it("pans left and forward at the top left corner at normalised speed", () => {
    const { canvas, scene, rts } = setup();
    const { zoom } = rts.state;
    move(canvas, 0, 0);
    scene.render();
    expect(32 - rts.state.targetX).toBeGreaterThan(0);
    expect(rts.state.targetZ - 24).toBeGreaterThan(0);
    expect(Math.hypot(rts.state.targetX - 32, rts.state.targetZ - 24)).toBeCloseTo(
      PAN_SPEED_PER_ZOOM * zoom * 0.1,
    );
  });
  it("pans back at the bottom edge", () => {
    const { canvas, scene, rts } = setup();
    move(canvas, 400, 599);
    scene.render();
    expect(rts.state.targetZ).toBeLessThan(24);
  });
  it("scales with zoom", () => {
    const travel = (zoomDelta: number): number => {
      const { canvas, scene, rts } = setup();
      rts.state = applyZoom(rts.state, zoomDelta);
      move(canvas, 0, 300);
      scene.render();
      return 32 - rts.state.targetX;
    };
    expect(travel(1000)).toBeGreaterThan(travel(-1000) * 5);
  });
  it("stops when the pointer leaves the band", () => {
    const { canvas, scene, rts } = setup();
    move(canvas, 0, 300);
    move(canvas, EDGE_PAN_MARGIN, 300);
    scene.render();
    expect(rts.state.targetX).toBe(32);
  });
  it("stops when the pointer leaves the canvas", () => {
    const { canvas, scene, rts } = setup();
    move(canvas, 0, 300);
    fire(canvas, "mouseleave", {});
    scene.render();
    expect(rts.state.targetX).toBe(32);
  });
  it("stops on window blur", () => {
    const { win, canvas, scene, rts } = setup();
    move(canvas, 0, 300);
    fire(win, "blur", {});
    scene.render();
    expect(rts.state.targetX).toBe(32);
  });
  it("reads the canvas size at move time", () => {
    const { canvas, scene, rts } = setup();
    Object.assign(canvas, { clientWidth: 400, clientHeight: 200 });
    move(canvas, 399, 100);
    scene.render();
    expect(rts.state.targetX).toBeGreaterThan(32);
    expect(rts.state.targetZ).toBe(24);
  });
  it("stops after unbind", () => {
    const { canvas, scene, rts, unbind } = setup();
    move(canvas, 0, 300);
    unbind();
    scene.render();
    move(canvas, 0, 300);
    scene.render();
    expect(rts.state.targetX).toBe(32);
  });
});
