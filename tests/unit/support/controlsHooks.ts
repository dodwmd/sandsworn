import { vi } from "vitest";
import type { ControlsHooks } from "../../../src/game/battleControls";
import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createDefLookup } from "../../../src/sim/defs";
import { PlacementMode } from "../../../src/ui/placement";
import { selectionPorts } from "./selectionPorts";

export const putImageData = vi.fn();
export const createImageData = vi.fn((width: number, height: number) => ({
  data: new Uint8ClampedArray(width * height * 4),
}));

export function stubCanvasContext(): void {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createImageData,
    putImageData,
  } as unknown as CanvasRenderingContext2D);
}

export function idleControls(): ControlsHooks {
  return {
    root: document.createElement("div"),
    commands: { submit: vi.fn() },
    placement: new PlacementMode(0),
    ...selectionPorts(),
    isRefinery: () => false,
    tip: { structureDefOf: () => undefined, factionOf: () => undefined },
    defs: createDefLookup(loadGameData(rawGameContent)),
    slabCost: 20,
    producesUnits: () => false,
  };
}
