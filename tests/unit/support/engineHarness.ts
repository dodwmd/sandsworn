import { vi, type MockInstance } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";

export interface EngineHarness {
  engine: NullEngine;
  frame(): void;
  runLoop: MockInstance<NullEngine["runRenderLoop"]>;
  stopLoop: MockInstance<NullEngine["stopRenderLoop"]>;
}

export function engineHarness(deltaMs = 100): EngineHarness {
  const engine = new NullEngine();
  const frames = new Set<() => void>();
  vi.spyOn(engine, "getDeltaTime").mockReturnValue(deltaMs);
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
