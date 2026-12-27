import { describe, expect, it } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createSnapshotFeed, type SnapshotFeed } from "../../src/game/snapshotFeed";
import type { EntityLayer, RenderEntities } from "../../src/render/entityLayer";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const WIRE_NEUTRAL = 255;

interface Synced {
  readonly entities: RenderEntities;
  readonly tick: number;
}

function setup(): {
  synced: Synced[];
  deliver: (snapshot: SnapshotMessage) => void;
  listeners: () => number;
  feed: {
    step: (deltaSeconds: number) => void;
    latest: SnapshotFeed["latest"];
    dispose: () => void;
  };
} {
  const synced: Synced[] = [];
  const listeners = new Set<(snapshot: SnapshotMessage) => void>();
  const layer: EntityLayer = {
    sync: (entities, tick) => synced.push({ entities, tick }),
    dispose: () => undefined,
  };
  let now = 0;
  const source = {
    onSnapshot(listener: (snapshot: SnapshotMessage) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const feed = createSnapshotFeed(source, layer, () => now, shapeByWireKind);
  return {
    synced,
    deliver: (snapshot) => {
      for (const listener of listeners) listener(snapshot);
    },
    listeners: () => listeners.size,
    feed: {
      step: (deltaSeconds: number) => {
        now += deltaSeconds;
        feed.step();
      },
      latest: () => feed.latest(),
      dispose: () => {
        feed.dispose();
      },
    },
  };
}

const near = (values: readonly number[]): unknown[] =>
  values.map((v): unknown => expect.closeTo(v, 9));
const row = (id: number, x: number, y = 0, owner = 0): Row => ({ id, x, y, owner });
const lastSync = (synced: Synced[]): Synced => {
  if (synced.length === 0) throw new Error("nothing synced");
  return synced[synced.length - 1];
};

describe("createSnapshotFeed", () => {
  it("syncs nothing before the first snapshot arrives", () => {
    const { synced, feed } = setup();
    feed.step(0.016);
    expect(synced).toHaveLength(0);
    expect(feed.latest()).toBeUndefined();
  });

  it("delivers a snapshot to the layer with owners mapped from the wire", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(7, [row(1, 2, 3, 0), row(2, 4, 5, WIRE_NEUTRAL), row(3, 6, 7, 1)]));
    feed.step(0.016);
    const { entities, tick } = lastSync(synced);
    expect(tick).toBe(7);
    expect(entities.owner).toEqual([0, -1, 1]);
    expect(entities.id).toEqual([1, 2, 3]);
    expect(entities.x).toEqual([2, 4, 6]);
    expect(entities.y).toEqual([3, 5, 7]);
    expect(entities.shape.map((shape) => shape.key)).toEqual(["infantry", "infantry", "infantry"]);
  });

  it("syncs an empty snapshot as zero entities", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, []));
    feed.step(0.016);
    expect(lastSync(synced).entities.id).toEqual([]);
  });

  it("exposes the latest snapshot for other consumers", () => {
    const { deliver, feed } = setup();
    const first = snapshotOfRows(1, [row(1, 0)]);
    const second = snapshotOfRows(2, [row(1, 1)]);
    deliver(first);
    deliver(second);
    deliver(first);
    expect(feed.latest()).toBe(second);
  });

  it("marks entities that moved between snapshots as moving and others as standing", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0), row(2, 5)]));
    feed.step(0.05);
    deliver(snapshotOfRows(2, [row(1, 1), row(2, 5)]));
    feed.step(0.016);
    expect(lastSync(synced).entities.moving).toEqual([true, false]);
  });

  it("interpolates both axes between snapshots over the observed arrival interval", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0, 0), row(2, 4, 2), row(3, 1, 0)]));
    feed.step(0.1);
    deliver(snapshotOfRows(2, [row(1, 10, 20), row(2, 4, 6), row(3, 5, 0)]));
    feed.step(0.05);
    expect(lastSync(synced).entities.x).toEqual(near([5, 4, 3]));
    expect(lastSync(synced).entities.y).toEqual(near([10, 4, 0]));
    feed.step(0.05);
    expect(lastSync(synced).entities.x).toEqual(near([10, 4, 5]));
    expect(lastSync(synced).entities.y).toEqual(near([20, 6, 0]));
    feed.step(0.5);
    expect(lastSync(synced).entities.y).toEqual(near([20, 6, 0]));
  });

  it("keeps the previous interval when two snapshots arrive between frames", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0)]));
    feed.step(0.1);
    deliver(snapshotOfRows(2, [row(1, 10)]));
    feed.step(0.1);
    deliver(snapshotOfRows(3, [row(1, 20)]));
    deliver(snapshotOfRows(4, [row(1, 30)]));
    feed.step(0.05);
    expect(lastSync(synced).entities.x).toEqual(near([25]));
  });

  it("shows the newest position when there is no interval to interpolate over", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0)]));
    deliver(snapshotOfRows(2, [row(1, 10)]));
    feed.step(0.016);
    expect(lastSync(synced).entities.x).toEqual(near([10]));
  });

  it("leaves no ghost for a despawned entity and snaps a spawned one", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0), row(2, 4)]));
    feed.step(0.1);
    deliver(snapshotOfRows(2, [row(2, 8), row(3, 6)]));
    feed.step(0.05);
    const { entities } = lastSync(synced);
    expect(entities.id).toEqual([2, 3]);
    expect(entities.x).toEqual([6, 6]);
    expect(entities.moving).toEqual([true, false]);
    expect(entities.x.every(Number.isFinite)).toBe(true);
  });

  it("ignores a stale snapshot without disturbing the arrival interval", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(5, [row(1, 0)]));
    feed.step(0.1);
    deliver(snapshotOfRows(6, [row(1, 10)]));
    feed.step(0.05);
    deliver(snapshotOfRows(4, [row(1, 99)]));
    feed.step(0);
    expect(lastSync(synced).entities.x).toEqual(near([5]));
    expect(lastSync(synced).tick).toBe(6);
  });

  it("unsubscribes on dispose and stops syncing", () => {
    const { synced, deliver, listeners, feed } = setup();
    expect(listeners()).toBe(1);
    feed.dispose();
    expect(listeners()).toBe(0);
    deliver(snapshotOfRows(1, [row(1, 0)]));
    feed.step(0.016);
    expect(synced).toHaveLength(0);
  });

  it("ignores a repeated tick without restarting the interpolation", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0)]));
    feed.step(0.1);
    deliver(snapshotOfRows(2, [row(1, 10)]));
    feed.step(0.05);
    deliver(snapshotOfRows(2, [row(1, 99)]));
    feed.step(0.025);
    expect(lastSync(synced).entities.x[0]).toBeCloseTo(7.5, 5);
  });

  it("does not slow interpolation for frames that ran before a start-up burst", () => {
    const { synced, deliver, feed } = setup();
    feed.step(0.1);
    feed.step(0.1);
    feed.step(0.1);
    deliver(snapshotOfRows(1, [row(1, 0)]));
    deliver(snapshotOfRows(2, [row(1, 10)]));
    feed.step(0.05);
    expect(lastSync(synced).entities.x).toEqual(near([10]));
  });

  it("does not crawl after a long pause between snapshots", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0)]));
    feed.step(0.1);
    deliver(snapshotOfRows(2, [row(1, 10)]));
    feed.step(30);
    deliver(snapshotOfRows(3, [row(1, 20)]));
    feed.step(0.1);
    expect(lastSync(synced).entities.x).toEqual(near([15]));
  });

  it("follows a shrinking arrival interval", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0)]));
    feed.step(0.2);
    deliver(snapshotOfRows(2, [row(1, 10)]));
    feed.step(0.05);
    deliver(snapshotOfRows(3, [row(1, 20)]));
    feed.step(0.025);
    expect(lastSync(synced).entities.x).toEqual(near([15]));
  });

  it("shows the only snapshot at its own position on a zero-length frame", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 3, 4)]));
    feed.step(0);
    expect(lastSync(synced).entities.x).toEqual(near([3]));
    expect(lastSync(synced).entities.y).toEqual(near([4]));
  });

  it("stays finite on a zero-length frame after a burst before the first frame", () => {
    const { synced, deliver, feed } = setup();
    deliver(snapshotOfRows(1, [row(1, 0)]));
    deliver(snapshotOfRows(2, [row(1, 10)]));
    feed.step(0);
    expect(lastSync(synced).entities.x).toEqual(near([10]));
  });
});
