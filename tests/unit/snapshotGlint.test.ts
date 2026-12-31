import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { HIDDEN, VISIBLE } from "../../src/shared/fogState";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { GlintMemory } from "../../src/worker/glintMemory";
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
    const { message } = buildSnapshot(sim, sim.step(), 0, new GlintMemory());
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
    const memory = new GlintMemory();
    sim.step();
    buildSnapshot(sim, [], 0, memory);
    expect(buildSnapshot(sim, [], 0, memory).message.glint).toHaveLength(0);
  });

  it("transfers the glint buffer with the snapshot", () => {
    const sim = freshSim();
    const { message, transfer } = buildSnapshot(sim, sim.step(), 0, new GlintMemory());
    expect(transfer).toContain(message.glint.buffer);
  });
});
