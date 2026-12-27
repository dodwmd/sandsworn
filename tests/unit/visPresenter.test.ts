import { describe, expect, it, vi, type Mock } from "vitest";
import { createVisPresenter } from "../../src/game/visPresenter";
import type { SnapshotMessage } from "../../src/game/protocol";
import { snapshotOfRows } from "./support/snapshotFixtures";

const MAP = { width: 2, height: 2 };

function withVis(tick: number, vis: number[]): SnapshotMessage {
  return {
    ...snapshotOfRows(tick, [{ id: 1, x: 1.7, y: 0.2, owner: 3 }]),
    vis: Uint8Array.from(vis),
  };
}

function setup(): {
  latest: { current: SnapshotMessage | undefined };
  fog: Mock;
  minimap: Mock;
  step: () => void;
} {
  const latest: { current: SnapshotMessage | undefined } = { current: undefined };
  const fog = vi.fn();
  const minimap = vi.fn();
  const presenter = createVisPresenter(
    () => latest.current,
    { map: MAP, viewerOwner: 0, ownerColors: [[1, 2, 3]] },
    { fog: { update: fog }, minimap: { update: minimap } },
  );
  return {
    latest,
    fog,
    minimap,
    step: () => {
      presenter.step();
    },
  };
}

describe("vis presenter", () => {
  it("does nothing before the first snapshot", () => {
    const { fog, minimap, step } = setup();
    step();
    expect(fog).not.toHaveBeenCalled();
    expect(minimap).not.toHaveBeenCalled();
  });

  it("passes the latest vis to the fog overlay and the minimap", () => {
    const { latest, fog, minimap, step } = setup();
    latest.current = withVis(1, [0, 1, 2, 2]);
    step();
    expect(Array.from(fog.mock.calls[0]?.[0] as Uint8Array)).toEqual([0, 1, 2, 2]);
    const input = minimap.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Array.from(input.fog as Uint8Array)).toEqual([0, 1, 2, 2]);
    expect(input.viewerOwner).toBe(0);
    expect(input.entities).toEqual([{ cellX: 1, cellY: 0, owner: 3 }]);
  });

  it("updates once per snapshot tick", () => {
    const { latest, fog, step } = setup();
    latest.current = withVis(1, [0, 0, 0, 0]);
    step();
    step();
    expect(fog).toHaveBeenCalledTimes(1);
    latest.current = withVis(2, [2, 2, 2, 2]);
    step();
    expect(fog).toHaveBeenCalledTimes(2);
  });

  it("skips snapshots without a vis grid", () => {
    const { latest, fog, minimap, step } = setup();
    latest.current = snapshotOfRows(1, []);
    step();
    expect(fog).not.toHaveBeenCalled();
    expect(minimap).not.toHaveBeenCalled();
  });

  it("skips a non-empty vis grid of the wrong size", () => {
    const { latest, fog, minimap, step } = setup();
    latest.current = withVis(1, [2, 2, 2]);
    step();
    expect(fog).not.toHaveBeenCalled();
    expect(minimap).not.toHaveBeenCalled();
  });

  it("presents a first snapshot at tick 0", () => {
    const { latest, fog, step } = setup();
    latest.current = withVis(0, [0, 0, 0, 0]);
    step();
    expect(fog).toHaveBeenCalledTimes(1);
  });

  it("maps the neutral wire owner to -1", () => {
    const { latest, minimap, step } = setup();
    latest.current = {
      ...withVis(1, [2, 2, 2, 2]),
      ...snapshotOfRows(1, [{ id: 1, x: 0, y: 0, owner: 255 }]),
      vis: Uint8Array.from([2, 2, 2, 2]),
    };
    step();
    const input = minimap.mock.calls[0]?.[0] as { entities: { owner: number }[] };
    expect(input.entities[0]?.owner).toBe(-1);
  });

  it("hands the viewer seat and owner colours to the minimap", () => {
    const minimap = vi.fn();
    const colors = [[9, 8, 7]] as const;
    const presenter = createVisPresenter(
      () => withVis(1, [0, 0, 0, 0]),
      { map: MAP, viewerOwner: 4, ownerColors: colors },
      { fog: { update: vi.fn() }, minimap: { update: minimap } },
    );
    presenter.step();
    const input = minimap.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(input.viewerOwner).toBe(4);
    expect(input.ownerColors).toBe(colors);
  });
});
