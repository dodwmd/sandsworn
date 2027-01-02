import { describe, expect, it } from "vitest";
import type { ClientMessage, SnapshotMessage } from "../../src/game/protocol";
import { SnapshotBuffer } from "../../src/game/interp";
import { SimClient, type Transport } from "../../src/game/simClient";
import { EMPTY_DISTURBANCE, EMPTY_HUD } from "./support/snapshotFixtures";

function snapshot(tick: number, entities: readonly [number, number, number][]): SnapshotMessage {
  const count = entities.length;
  return {
    type: "snapshot",
    tick,
    entities: {
      id: Uint32Array.from(entities.map(([id]) => id)),
      x: Float32Array.from(entities.map(([, x]) => x)),
      y: Float32Array.from(entities.map(([, , y]) => y)),
      hp: new Int32Array(count),
      owner: new Uint8Array(count),
      def: new Uint16Array(count),
      kind: new Uint8Array(count),
      order: new Uint8Array(count),
      state: new Uint8Array(count),
      cargo: new Int32Array(count),
      carriedBy: new Int32Array(count).fill(-1),
    },
    events: [],
    vis: new Uint8Array(count),
    glint: new Int32Array(0),
    disturbance: EMPTY_DISTURBANCE,
    slabs: new Int32Array(0),
    hud: EMPTY_HUD,
  };
}

describe("SnapshotBuffer", () => {
  it("interpolates to the midpoint", () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(1, [[7, 0, 10]]));
    buffer.push(snapshot(2, [[7, 10, 20]]));
    expect(buffer.sample(0.5).get(7)).toEqual({ x: 5, y: 15 });
  });

  it("clamps alpha to [0,1]", () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(1, [[7, 0, 0]]));
    buffer.push(snapshot(2, [[7, 10, 10]]));
    expect(buffer.sample(-3).get(7)).toEqual({ x: 0, y: 0 });
    expect(buffer.sample(9).get(7)).toEqual({ x: 10, y: 10 });
  });

  it("snaps spawned entities and hides despawned ones", () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(1, [[1, 0, 0]]));
    buffer.push(snapshot(2, [[2, 4, 4]]));
    const sampled = buffer.sample(0.5);
    expect(sampled.get(2)).toEqual({ x: 4, y: 4 });
    expect(sampled.has(1)).toBe(false);
  });

  it("ignores out-of-order and duplicate snapshots", () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot(1, [[1, 0, 0]]));
    buffer.push(snapshot(3, [[1, 10, 0]]));
    buffer.push(snapshot(2, [[1, 99, 0]]));
    buffer.push(snapshot(3, [[1, 77, 0]]));
    expect(buffer.sample(1).get(1)).toEqual({ x: 10, y: 0 });
    expect(buffer.sample(0).get(1)).toEqual({ x: 0, y: 0 });
  });

  it("returns nothing when empty and the snapshot itself when only one", () => {
    const buffer = new SnapshotBuffer();
    expect(buffer.sample(0.5).size).toBe(0);
    buffer.push(snapshot(1, [[1, 3, 4]]));
    expect(buffer.sample(0.5).get(1)).toEqual({ x: 3, y: 4 });
  });
});

class FakeTransport implements Transport {
  readonly posted: ClientMessage[] = [];
  onmessage: Transport["onmessage"] = null;
  postMessage(message: ClientMessage): void {
    this.posted.push(message);
  }
}

describe("SimClient", () => {
  it("posts the init message", () => {
    const transport = new FakeTransport();
    new SimClient(transport).init({ level: "l1", factions: ["a", "b"], seed: 5 });
    expect(transport.posted).toEqual([
      { type: "init", level: "l1", factions: ["a", "b"], seed: 5 },
    ]);
  });

  it("batches commands into one message per flush", () => {
    const transport = new FakeTransport();
    const client = new SimClient(transport);
    client.submit([{ type: "move" }]);
    client.submit([{ type: "stop" }, { type: "attack" }]);
    expect(transport.posted).toHaveLength(0);
    client.flush();
    client.flush();
    expect(transport.posted).toEqual([
      { type: "commands", cmds: [{ type: "move" }, { type: "stop" }, { type: "attack" }] },
    ]);
  });

  it("forwards snapshots to subscribers", () => {
    const transport = new FakeTransport();
    const client = new SimClient(transport);
    const received: number[] = [];
    client.onSnapshot((message) => received.push(message.tick));
    transport.onmessage?.({ data: snapshot(4, []) });
    expect(received).toEqual([4]);
  });

  it("forwards the visibility mask untouched", () => {
    const transport = new FakeTransport();
    const client = new SimClient(transport);
    const received: Uint8Array[] = [];
    client.onSnapshot((message) => received.push(message.vis));
    const message = { ...snapshot(1, []), vis: Uint8Array.of(0, 1, 2) };
    transport.onmessage?.({ data: message });
    expect(received).toEqual([Uint8Array.of(0, 1, 2)]);
  });

  it("does not notify snapshot listeners of other message types", () => {
    const transport = new FakeTransport();
    const client = new SimClient(transport);
    const received: number[] = [];
    client.onSnapshot((message) => received.push(message.tick));
    transport.onmessage?.({ data: { type: "error", message: "boom" } });
    expect(received).toEqual([]);
  });
});
