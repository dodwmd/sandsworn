import { describe, expect, it } from "vitest";
import { selectionAids, type ControlsDeps } from "../../src/game/battleControls";
import { createLastBuilt } from "../../src/game/lastBuilt";

const noHud = { boxes: () => [], contains: () => false, dispose: () => undefined };
const canvas = { getBoundingClientRect: () => ({ width: 800, height: 600 }) };
const noSnapshotYet = { latest: () => undefined, canvas } as unknown as ControlsDeps;

const aids = selectionAids(noSnapshotYet, createLastBuilt(), noHud);

describe("selection aids before the first snapshot", () => {
  it("find no units of a type", () => {
    expect(aids.sameType(1)).toEqual([]);
  });

  it("do not move the camera", () => {
    expect(() => {
      aids.focus([1, 2]);
    }).not.toThrow();
  });

  it("have no last built structure", () => {
    expect(aids.lastBuilt()).toBeUndefined();
  });
});
