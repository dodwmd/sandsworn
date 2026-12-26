import { vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { bindCameraInput, createRtsCamera } from "../../../src/render/camera";
import type { Scene } from "@babylonjs/core/scene";
import { createRenderScene } from "../../../src/render/renderScene";

const DEFAULT_STEP_SECONDS = 0.1;
export const cameraBounds = { width: 64, height: 48 };

export interface CameraFixture {
  win: EventTarget;
  canvas: HTMLCanvasElement;
  scene: Scene;
  rts: ReturnType<typeof createRtsCamera>;
  step: (seconds?: number) => void;
  unbind: () => void;
}

export function fire(target: EventTarget, type: string, props: object): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), props);
  target.dispatchEvent(event);
  return event;
}

export function setupCameraFixture(): CameraFixture {
  const win = new EventTarget();
  vi.stubGlobal("window", win);
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 800,
    clientHeight: 600,
  }) as unknown as HTMLCanvasElement;
  const engine = new NullEngine();
  const scene = createRenderScene(engine);
  const rts = createRtsCamera(scene, cameraBounds);
  const input = bindCameraInput(rts, canvas);
  return {
    win,
    canvas,
    scene,
    rts,
    step: (seconds = DEFAULT_STEP_SECONDS) => {
      input.step(seconds);
    },
    unbind: () => {
      input.dispose();
    },
  };
}
