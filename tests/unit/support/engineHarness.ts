import { vi, type MockInstance } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";

export interface EngineHarness {
  engine: NullEngine;
  frame(): void;
  runLoop: MockInstance<NullEngine["runRenderLoop"]>;
  stopLoop: MockInstance<NullEngine["stopRenderLoop"]>;
}

export function engineHarness(): EngineHarness {
  const engine = new NullEngine();
  const frames = new Set<() => void>();
  vi.spyOn(engine, "getDeltaTime").mockImplementation(() => {
    throw new Error("the render loop owns the frame clock; do not read engine.getDeltaTime()");
  });
  const runLoop = vi.spyOn(engine, "runRenderLoop").mockImplementation((fn) => {
    frames.add(fn);
  });
  const stopLoop = vi.spyOn(engine, "stopRenderLoop").mockImplementation((fn) => {
    if (fn) frames.delete(fn);
  });
  return {
    engine,
    frame: () => {
      for (const fn of frames) fn();
    },
    runLoop,
    stopLoop,
  };
}

export function stubCanvasContext(): void {
  const context = {
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: () => undefined,
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((id: string) =>
    id === "2d" ? context : null) as unknown as HTMLCanvasElement["getContext"]);
}
