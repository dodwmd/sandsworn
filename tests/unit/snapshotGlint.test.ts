import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { HIDDEN, VISIBLE } from "../../src/shared/fogState";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { SnapshotMemory } from "../../src/worker/snapshotMemory";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { requireLevel, withoutWyrms } from "./support/shippedData";

const level = withoutWyrms(requireLevel(loadGameData(rawGameContent), "level-01"));

function freshSim(): Sim {
  return createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 3 },
    level,
  );
}

function tilesOf(glint: Int32Array): number[] {
  return Array.from({ length: glint.length / 2 }, (_, i) => glint[2 * i]);
}

describe("snapshot glint amounts", () => {
  it("carries only tiles the player sees and matches the sim amounts", () => {
    const sim = freshSim();
    const { message } = buildSnapshot(sim, sim.step(), 0, new SnapshotMemory());
    const tiles = tilesOf(message.glint);
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) expect(message.vis[tile]).toBe(VISIBLE);
    expect(tiles).toHaveLength(message.vis.filter((state) => state === VISIBLE).length);
    message.glint.forEach((value, index) => {
      if (index % 2 === 1) expect(value).toBe(sim.world.grid.glints[message.glint[index - 1]]);
    });
    expect(message.vis.some((state) => state === HIDDEN)).toBe(true);
  });

  it("sends a tile again only when its amount changed", () => {
    const sim = freshSim();
    const memory = new SnapshotMemory();
    sim.step();
    buildSnapshot(sim, [], 0, memory);
    expect(buildSnapshot(sim, [], 0, memory).message.glint).toHaveLength(0);
  });

  it("carries the visible slab tiles once and transfers the buffer", () => {
    const sim = freshSim();
    const memory = new SnapshotMemory();
    const first = buildSnapshot(sim, sim.step(), 0, memory);
    expect(first.message.slabs.length).toBeGreaterThan(0);
    for (const tile of first.message.slabs) {
      expect(sim.world.grid.slabs[tile]).toBe(1);
      expect(first.message.vis[tile]).toBe(VISIBLE);
    }
    expect(first.transfer).toContain(first.message.slabs.buffer);
    expect(buildSnapshot(sim, [], 0, memory).message.slabs).toHaveLength(0);
  });

  it("transfers the glint buffer with the snapshot", () => {
    const sim = freshSim();
    const { message, transfer } = buildSnapshot(sim, sim.step(), 0, new SnapshotMemory());
    expect(transfer).toContain(message.glint.buffer);
  });
});
