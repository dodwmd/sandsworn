import { vi } from "vitest";
import type { ControlsHooks } from "../../../src/game/battleControls";

export const putImageData = vi.fn();

export function stubCanvasContext(): void {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createImageData: (width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData,
  } as unknown as CanvasRenderingContext2D);
}

export function idleControls(): ControlsHooks {
  return {
    root: document.createElement("div"),
    commands: { submit: vi.fn() },
    unitDefOf: () => undefined,
  };
}
