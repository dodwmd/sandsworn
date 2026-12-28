import { describe, expect, it, vi, type Mock } from "vitest";
import { createVisPresenter } from "../../src/game/visPresenter";
import type { SnapshotMessage } from "../../src/game/protocol";
import { snapshotOfRows } from "./support/snapshotFixtures";

const MAP = { width: 2, height: 2 };

function withVis(tick: number, vis: number[]): SnapshotMessage {
  return { ...snapshotOfRows(tick, []), vis: Uint8Array.from(vis) };
}

function setup(): {
  latest: { current: SnapshotMessage | undefined };
  sink: Mock;
  step: () => void;
} {
  const latest: { current: SnapshotMessage | undefined } = { current: undefined };
  const sink = vi.fn();
  const presenter = createVisPresenter(() => latest.current, MAP, { update: sink });
  return {
    latest,
    sink,
    step: () => {
      presenter.step();
    },
  };
}

describe("vis presenter", () => {
  it("does nothing before the first snapshot", () => {
    const { sink, step } = setup();
    step();
    expect(sink).not.toHaveBeenCalled();
  });

  it("passes the latest vis to the sink", () => {
    const { latest, sink, step } = setup();
    latest.current = withVis(1, [0, 1, 2, 2]);
    step();
    expect(Array.from(sink.mock.calls[0]?.[0] as Uint8Array)).toEqual([0, 1, 2, 2]);
  });

  it("updates once per snapshot tick", () => {
    const { latest, sink, step } = setup();
    latest.current = withVis(1, [0, 0, 0, 0]);
    step();
    step();
    expect(sink).toHaveBeenCalledTimes(1);
    latest.current = withVis(2, [2, 2, 2, 2]);
    step();
    expect(sink).toHaveBeenCalledTimes(2);
  });

  it("skips snapshots without a vis grid", () => {
    const { latest, sink, step } = setup();
    latest.current = snapshotOfRows(1, []);
    step();
    expect(sink).not.toHaveBeenCalled();
  });

  it("skips a non-empty vis grid of the wrong size", () => {
    const { latest, sink, step } = setup();
    latest.current = withVis(1, [2, 2, 2]);
    step();
    expect(sink).not.toHaveBeenCalled();
  });

  it("presents a first snapshot at tick 0", () => {
    const { latest, sink, step } = setup();
    latest.current = withVis(0, [0, 0, 0, 0]);
    step();
    expect(sink).toHaveBeenCalledTimes(1);
  });
});
