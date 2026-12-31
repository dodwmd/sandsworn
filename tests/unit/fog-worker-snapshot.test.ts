import { describe, expect, it } from "vitest";
import { VISIBLE } from "../../src/shared/fogState";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { SimHost } from "../../src/worker/host";
import { createSimFromInit } from "../../src/worker/simFactory";
import { recordingPort } from "./support/workerFixtures";
import { SCOUT, setup, withFog } from "./support/fogFixture";

describe("worker snapshot with fog", () => {
  it("carries the local player's visibility grid and hides enemies in fog", () => {
    const { sim, add } = withFog(8, 8);
    const mine = add(0, SCOUT, 1, 1);
    const near = add(1, SCOUT, 3, 1);
    add(1, SCOUT, 7, 7);
    const { message } = buildSnapshot(sim, sim.step(), 0);
    expect([...message.entities.id]).toEqual([mine, near]);
    expect(message.vis).toHaveLength(64);
    expect(message.vis[1 * 8 + 1]).toBe(VISIBLE);
    expect(message.vis[7 * 8 + 7]).toBe(0);
  });

  it("sends every living entity and an empty grid when no fog is installed", () => {
    const { sim, add } = setup(8, 8);
    add(0, SCOUT, 1, 1);
    add(1, SCOUT, 7, 7);
    const { message } = buildSnapshot(sim, [], 0);
    expect(message.entities.id).toHaveLength(2);
    expect(message.vis).toHaveLength(0);
  });

  it("is filtered for the local player, not the opponent", () => {
    const { sim, add } = withFog(8, 8);
    add(1, SCOUT, 6, 6);
    const { message } = buildSnapshot(sim, [], 0);
    expect(message.entities.id).toHaveLength(0);
    expect(message.vis.every((cell) => cell === 0)).toBe(true);
  });

  it("is built from the requested player's view", () => {
    const { sim, add } = withFog(8, 8);
    const mine = add(1, SCOUT, 6, 6);
    add(0, SCOUT, 0, 0);
    sim.step();
    const { message } = buildSnapshot(sim, [], 1);
    expect([...message.entities.id]).toEqual([mine]);
    expect(message.vis[6 * 8 + 6]).toBe(VISIBLE);
  });

  it("is posted by the host for player 0 only", () => {
    const port = recordingPort();
    const host = new SimHost(port, () => {
      const { sim, add } = withFog(8, 8);
      add(0, SCOUT, 0, 0);
      add(1, SCOUT, 7, 7);
      return sim;
    });
    host.handle({ type: "init", level: "x", factions: ["a", "b"], seed: 1 });
    host.step();
    host.publish();
    expect(port.snapshots()[0]?.entities.id).toHaveLength(1);
    expect(port.snapshots()[0]?.entities.owner[0]).toBe(0);
  });

  it("is delivered by the host for a real level", () => {
    const port = recordingPort();
    const host = new SimHost(port, createSimFromInit);
    host.handle({ type: "init", level: "level-01", factions: ["meridian", "tessarine"], seed: 3 });
    host.step();
    host.publish();
    expect(port.snapshots()[0]?.vis).toHaveLength(96 * 96);
  });
});
