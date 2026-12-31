import { describe, expect, it } from "vitest";
import { ownerFromWire, type ServerMessage, type SnapshotMessage } from "../../src/game/protocol";
import { SnapshotBuffer } from "../../src/game/interp";
import { SimClient, type Transport } from "../../src/game/simClient";
import { despawnEntity, spawnEntity } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import { SimHost, type HostPort } from "../../src/worker/host";
import { makeTestSim } from "./support/workerFixtures";

const ANY_UNIT_DEF = 1;
const ANY_REUSED_DEF = 9;

const NEUTRAL = -1;

interface Loopback {
  host: SimHost;
  client: SimClient;
  sim: () => Sim;
  received: SnapshotMessage[];
  sentBuffers: ArrayBuffer[][];
  errors: string[];
}

function loopback(create = makeTestSim): Loopback {
  const received: SnapshotMessage[] = [];
  const sentBuffers: ArrayBuffer[][] = [];
  const errors: string[] = [];
  const sims: Sim[] = [];
  let deliver: Transport["onmessage"] = null;
  const port: HostPort = {
    postMessage(message: ServerMessage, transfer: ArrayBuffer[]) {
      sentBuffers.push(transfer);
      deliver?.({ data: structuredClone(message, { transfer }) });
    },
  };
  const host = new SimHost(port, (init) => {
    const sim = create(init);
    sims.push(sim);
    return sim;
  });
  const transport: Transport = {
    postMessage: (message) => {
      host.handle(structuredClone(message));
    },
    get onmessage() {
      return deliver;
    },
    set onmessage(next) {
      deliver = next;
    },
  };
  const client = new SimClient(transport);
  client.onSnapshot((snapshot) => received.push(snapshot));
  client.onError((message) => errors.push(message));
  client.init({ level: "test", factions: ["a", "b"], seed: 7 });
  return { host, client, sim: () => sims[sims.length - 1], received, sentBuffers, errors };
}

describe("host to client loopback with structured clone transfer", () => {
  it("detaches every sent buffer and delivers typed columns for ticks 1..n", () => {
    const { host, received, sentBuffers } = loopback();
    for (let i = 0; i < 4; i++) {
      host.step();
      host.publish();
    }
    expect(received.map((s) => s.tick)).toEqual([1, 2, 3, 4]);
    for (const buffers of sentBuffers) {
      expect(buffers).toHaveLength(12);
      for (const buffer of buffers) expect(buffer.byteLength).toBe(0);
    }
    const { entities, vis } = received[0];
    expect(entities.id).toBeInstanceOf(Uint32Array);
    expect(entities.x).toBeInstanceOf(Float32Array);
    expect(entities.y).toBeInstanceOf(Float32Array);
    expect(entities.hp).toBeInstanceOf(Int32Array);
    expect(entities.owner).toBeInstanceOf(Uint8Array);
    expect(entities.def).toBeInstanceOf(Uint16Array);
    expect(entities.kind).toBeInstanceOf(Uint8Array);
    expect(vis).toBeInstanceOf(Uint8Array);
    expect(vis).toHaveLength(0);
    expect(Array.from(entities.x)).toEqual([1, 5]);
  });

  it("keeps ticking after buffers were transferred away", () => {
    const { host, received } = loopback();
    host.step();
    host.publish();
    host.step();
    host.publish();
    expect(Array.from(received[1].entities.hp)).toEqual([90, 40]);
  });

  it("flows events from commands through the client to the snapshot", () => {
    const { host, client, received } = loopback();
    client.submit([{ type: "stop", unitIds: [999] }]);
    client.flush();
    host.step();
    host.publish();
    expect(received[0]?.events).toEqual([
      { type: "commandRejected", reason: "unknownUnit", player: 0 },
    ]);
  });

  it("interpolates the midpoint between two received snapshots", () => {
    const { host, sim, received } = loopback();
    const buffer = new SnapshotBuffer();
    host.step();
    host.publish();
    sim().world.store.x[0] = 3 << 16;
    host.step();
    host.publish();
    received.forEach((snapshot) => {
      buffer.push(snapshot);
    });
    expect(buffer.sample(0.5).get(0)).toEqual({ x: 2, y: 3 });
  });

  it("reports an init failure through the client error listener", () => {
    const { errors } = loopback(() => {
      throw new Error("no such level");
    });
    expect(errors).toEqual(["init failed: no such level"]);
  });

  it("carries neutral owners as 255 and the client maps them back to -1", () => {
    const { host, sim, received } = loopback();
    spawnEntity(sim().world, { def: ANY_UNIT_DEF, kind: 1, owner: NEUTRAL, x: 0, y: 0, hp: 1 });
    host.step();
    host.publish();
    const { owner } = received[0].entities;
    expect(Array.from(owner)).toEqual([0, 1, 255]);
    expect(Array.from(owner, ownerFromWire)).toEqual([0, 1, NEUTRAL]);
  });

  it("reuses a freed slot id in the same tick, so interpolation bridges the two entities", () => {
    const { host, sim, received } = loopback();
    const buffer = new SnapshotBuffer();
    host.step();
    host.publish();
    despawnEntity(sim().world, 0);
    const reused = spawnEntity(sim().world, {
      def: ANY_REUSED_DEF,
      kind: 1,
      owner: 1,
      x: 5 << 16,
      y: 3 << 16,
      hp: 1,
    });
    expect(reused).toBe(0);
    host.step();
    host.publish();
    received.forEach((snapshot) => {
      buffer.push(snapshot);
    });
    expect(buffer.sample(0.5).get(0)).toEqual({ x: 3, y: 3 });
  });
});

describe("ownerFromWire", () => {
  it("leaves faction owners alone", () => {
    expect([0, 1, 7, 254].map(ownerFromWire)).toEqual([0, 1, 7, 254]);
  });
});
