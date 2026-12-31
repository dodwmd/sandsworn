import { describe, expect, it } from "vitest";
import { selectionAids, type ControlsDeps } from "../../src/game/battleControls";
import { createLastBuilt } from "../../src/game/lastBuilt";

const noHud = { boxes: () => [], contains: () => false, dispose: () => undefined };
const noSnapshotYet = { latest: () => undefined } as unknown as ControlsDeps;

describe("selection aids before the first snapshot", () => {
  it("find no units of a type and do not move the camera", () => {
    const aids = selectionAids(noSnapshotYet, createLastBuilt(), noHud);
    expect(aids.sameType(1)).toEqual([]);
    expect(() => {
      aids.focus([1, 2]);
    }).not.toThrow();
    expect(aids.lastBuilt()).toBeUndefined();
  });
});
