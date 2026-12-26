import { vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { bindCameraInput, createRtsCamera } from "../../../src/render/camera";

export const cameraBounds = { width: 64, height: 48 };

export interface CameraFixture {
  win: EventTarget;
  canvas: HTMLCanvasElement;
  scene: Scene;
  rts: ReturnType<typeof createRtsCamera>;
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
  vi.spyOn(engine, "getDeltaTime").mockReturnValue(100);
  const scene = new Scene(engine);
  const rts = createRtsCamera(scene, cameraBounds);
  return { win, canvas, scene, rts, unbind: bindCameraInput(rts, canvas) };
}
