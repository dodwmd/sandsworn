import { describe, expect, it, vi } from "vitest";
import type { SimEvent } from "../../src/sim/world";
import { LOCAL_PLAYER } from "../../src/shared/localPlayer";
import { SimHost } from "../../src/worker/host";
import type { Sim } from "../../src/sim/tick";
import type { SnapshotMessage } from "../../src/game/protocol";
import {
  ANY_STRUCTURE_DEF,
  ANY_UNIT_DEF,
  columnsOf,
  initMessage,
  makeTestSim,
  recordingPort,
  type RecordingPort,
} from "./support/workerFixtures";
import { throwNonError } from "./support/throwNonError";

function slab(order: number): SimEvent {
  return { type: "slabPlaced", player: 0, x: order, y: 0 };
}

interface Rig {
  host: SimHost;
  port: RecordingPort;
  sims: Sim[];
}

function rig(): Rig {
  const port = recordingPort();
  const sims: Sim[] = [];
  const host = new SimHost(port, (init) => {
    const sim = makeTestSim(init);
    sims.push(sim);
    return sim;
  });
  return { host, port, sims };
}

function errors(port: RecordingPort): string[] {
  return port.posted.flatMap(({ message }) => (message.type === "error" ? [message.message] : []));
}

describe("SimHost", () => {
  it("posts one snapshot per published step with increasing tick numbers after init", () => {
    const { host, port } = rig();
    host.handle(initMessage);
    for (let i = 0; i < 5; i++) {
      host.step();
      host.publish();
    }
    expect(port.snapshots().map((s) => s.tick)).toEqual([1, 2, 3, 4, 5]);
  });

  it("reports the living entities as float columns", () => {
    const { host, port } = rig();
    host.handle(initMessage);
    host.step();
    host.publish();
    const { entities } = port.snapshots()[0];
    expect(Array.from(entities.id)).toEqual([0, 1]);
    expect(Array.from(entities.x)).toEqual([1, 5]);
    expect(Array.from(entities.y)).toEqual([3, 2]);
    expect(Array.from(entities.hp)).toEqual([90, 40]);
    expect(Array.from(entities.owner)).toEqual([0, 1]);
    expect(Array.from(entities.def)).toEqual([ANY_UNIT_DEF, ANY_STRUCTURE_DEF]);
    expect(Array.from(entities.kind)).toEqual([1, 2]);
  });

  it("sends every glint amount once, then only changes, and starts over on a new init", () => {
    const { host, port } = rig();
    host.handle(initMessage);
    host.step();
    host.publish();
    host.step();
    host.publish();
    host.handle(initMessage);
    host.step();
    host.publish();
    const [first, second, afterInit] = port.snapshots().map((snapshot) => snapshot.glint.length);
    expect(first).toBeGreaterThan(0);
    expect(second).toBe(0);
    expect(afterInit).toBe(first);
  });

  it("omits despawned entities from the snapshot", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    sims[0]?.world.store.free(0);
    host.step();
    host.publish();
    expect(Array.from(port.snapshots()[0]?.entities.id ?? [])).toEqual([1]);
  });

  it("transfers every column buffer and gives each snapshot its own memory", () => {
    const { host, port } = rig();
    host.handle(initMessage);
    host.step();
    host.publish();
    host.step();
    host.publish();
    const [first, second] = port.snapshots();
    const [firstPost] = port.posted;
    const buffers = (snapshot: SnapshotMessage | undefined): ArrayBufferLike[] =>
      snapshot ? columnsOf(snapshot).map((column) => column.buffer) : [];
    buffers(first).forEach((buffer, index) => {
      expect(firstPost.transfer[index]).toBe(buffer);
    });
    expect(firstPost.transfer).toHaveLength(12);
    const firstBuffers = new Set(buffers(first));
    expect(buffers(second).some((buffer) => firstBuffers.has(buffer))).toBe(false);
  });

  it("does not share memory with sim state", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    host.step();
    host.publish();
    const { hp } = port.snapshots()[0].entities;
    hp.fill(0);
    expect(sims[0].world.store.hp[0]).toBe(90);
  });

  it("forwards sim events", () => {
    const { host, port } = rig();
    host.handle(initMessage);
    host.handle({ type: "commands", cmds: [{ type: "stop", unitIds: [999] }] });
    host.step();
    host.publish();
    expect(port.snapshots()[0]?.events).toEqual([
      { type: "commandRejected", reason: "unknownUnit", player: LOCAL_PLAYER },
    ]);
  });

  it("publishes the events of every step since the last snapshot, in order", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    let n = 0;
    vi.spyOn(sims[0], "step").mockImplementation(() => [slab(++n)]);
    host.step();
    host.step();
    host.publish();
    host.step();
    host.publish();
    const [first, second] = port.snapshots();
    expect(first.events).toEqual([slab(1), slab(2)]);
    expect(second.events).toEqual([slab(3)]);
  });

  it("names a snapshot failure and stops publishing", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    host.step();
    vi.spyOn(sims[0], "snapshot").mockImplementation(() => {
      throw new Error("boom");
    });
    host.publish();
    expect(errors(port)).toEqual(["snapshot failed: boom"]);
    host.step();
    host.publish();
    expect(port.snapshots()).toEqual([]);
  });

  it("drops the steps pending before a new init", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    vi.spyOn(sims[0], "step").mockImplementation(() => [slab(1)]);
    host.step();
    host.handle(initMessage);
    host.publish();
    expect(port.snapshots()[0].events).toEqual([]);
  });

  it("submits commands for the local player", () => {
    const { host, sims } = rig();
    host.handle(initMessage);
    host.handle({ type: "commands", cmds: [{ type: "stop", unitIds: [0] }] });
    host.step();
    host.publish();
    expect(sims[0]?.log).toEqual([
      { tick: 0, player: LOCAL_PLAYER, command: { type: "stop", unitIds: [0] } },
    ]);
  });

  it("applies a mixed batch and ignores a player field set by the client", () => {
    const { host, sims } = rig();
    host.handle(initMessage);
    host.handle({
      type: "commands",
      cmds: [
        { type: "stop", unitIds: [0], player: 1 },
        { type: "stop", unitIds: [0] },
      ],
    });
    host.step();
    host.publish();
    expect(sims[0]?.log.map((entry) => entry.player)).toEqual([LOCAL_PLAYER, LOCAL_PLAYER]);
  });

  it("reports a throwing system as an error, drops the sim and never steps it again", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    host.step();
    host.publish();
    let calls = 0;
    sims[0]?.systems.push(() => {
      calls++;
      throw new Error("system exploded");
    });
    host.step();
    host.publish();
    host.step();
    host.publish();
    host.step();
    host.publish();
    expect(errors(port)).toEqual(["step failed: system exploded"]);
    expect(calls).toBe(1);
    expect(port.snapshots()).toHaveLength(1);
  });

  it("reports a non-Error step failure", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    sims[0]?.systems.push(throwNonError);
    host.step();
    host.publish();
    expect(errors(port)).toEqual(["step failed: plain"]);
  });

  it("recovers from a failed step on a fresh init", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    sims[0]?.systems.push(() => {
      throw new Error("x");
    });
    host.step();
    host.publish();
    host.handle(initMessage);
    host.step();
    host.publish();
    expect(port.snapshots().map((s) => s.tick)).toEqual([1]);
  });

  it("passes the init seed to the factory untouched", () => {
    const seen: number[] = [];
    const host = new SimHost(recordingPort(), (init) => {
      seen.push(init.seed);
      return makeTestSim(init);
    });
    host.handle({ ...initMessage, seed: 424242 });
    expect(seen).toEqual([424242]);
  });

  it("rejects commands before init with an error message", () => {
    const { host, port } = rig();
    host.handle({ type: "commands", cmds: [{ type: "stop", unitIds: [0] }] });
    expect(errors(port)).toEqual(["commands received before init"]);
  });

  it("posts nothing on tick before init", () => {
    const { host, port } = rig();
    host.step();
    host.publish();
    expect(port.posted).toEqual([]);
  });

  it.each([null, "init", { type: "nope" }, { type: "commands", cmds: 3 }, { type: "init" }])(
    "answers malformed message %j with an error and keeps running",
    (data) => {
      const { host, port } = rig();
      host.handle(initMessage);
      host.handle(data);
      host.step();
      host.publish();
      expect(errors(port)).toHaveLength(1);
      expect(port.snapshots()).toHaveLength(1);
    },
  );

  it("reports a factory failure as an error and stays uninitialised", () => {
    const port = recordingPort();
    const host = new SimHost(port, () => {
      throw new Error("unknown level 'zzz'");
    });
    host.handle(initMessage);
    host.step();
    host.publish();
    expect(errors(port)).toEqual(["init failed: unknown level 'zzz'"]);
    expect(port.snapshots()).toEqual([]);
  });

  it("reports a non-Error factory failure", () => {
    const port = recordingPort();
    const host = new SimHost(port, throwNonError);
    host.handle(initMessage);
    expect(errors(port)).toEqual(["init failed: plain"]);
  });

  it("drops the previous sim when a re-init fails", () => {
    const port = recordingPort();
    let calls = 0;
    const host = new SimHost(port, (init) => {
      calls++;
      if (calls > 1) throw new Error("bad");
      return makeTestSim(init);
    });
    host.handle(initMessage);
    host.handle(initMessage);
    host.step();
    host.publish();
    expect(port.snapshots()).toEqual([]);
  });

  it("replaces the sim on a second init", () => {
    const { host, port } = rig();
    host.handle(initMessage);
    host.step();
    host.publish();
    host.step();
    host.publish();
    host.handle(initMessage);
    host.step();
    host.publish();
    expect(port.snapshots().map((s) => s.tick)).toEqual([1, 2, 1]);
  });

  it("stops responding after dispose", () => {
    const { host, port } = rig();
    host.handle(initMessage);
    host.dispose();
    host.step();
    host.publish();
    host.handle(initMessage);
    host.handle(null);
    expect(port.posted).toEqual([]);
  });

  it("produces identical snapshots for the same command stream however frames are chunked", () => {
    const run = (ticksPerFrame: number[]): string => {
      const { host, port } = rig();
      host.handle(initMessage);
      let tick = 0;
      for (const count of ticksPerFrame) {
        for (let i = 0; i < count; i++) {
          if (tick === 2) host.handle({ type: "commands", cmds: [{ type: "stop", unitIds: [0] }] });
          if (tick === 4)
            host.handle({ type: "commands", cmds: [{ type: "stop", unitIds: [77] }] });
          host.step();
          host.publish();
          tick++;
        }
      }
      return JSON.stringify(
        port.snapshots().map((s) => ({
          tick: s.tick,
          events: s.events,
          columns: columnsOf(s).map((column) => Array.from(column)),
        })),
      );
    };
    expect(run([6])).toBe(run([1, 1, 1, 1, 1, 1]));
    expect(run([6])).toBe(run([2, 4]));
  });
});
