import { describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "../golden/golden";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { buildSim, run, script, TICKS } from "./support/replayScenario";

describe("replay determinism", () => {
  it("produces identical per-tick hashes for the same seed and commands", () => {
    expect(run(buildSim(42), script)).toEqual(run(buildSim(42), script));
  });

  it("applies every scripted command and moves the units it orders", () => {
    const sim = buildSim(42);
    const spawnTile = (id: number): number[] => [sim.world.store.x[id], sim.world.store.y[id]];
    const unitTwoSpawn = spawnTile(2);
    const unitZeroStartX = sim.world.store.x[0];
    const beforeCommand = buildSim(42);
    run(beforeCommand, script, 4);
    expect([beforeCommand.world.store.x[2], beforeCommand.world.store.y[2]]).toEqual(unitTwoSpawn);
    run(sim, script);
    expect(sim.log).toHaveLength(script.length);
    expect(sim.world.store.x[0]).toBeGreaterThan(unitZeroStartX);
    expect(sim.world.store.x[0]).toBeLessThanOrEqual(fromInt(12));
    expect(spawnTile(2)).not.toEqual(unitTwoSpawn);
  });

  it("replays the recorded log into a fresh sim with the same hashes", () => {
    const original = buildSim(42);
    const originalHashes = run(original, script);
    const replayed = buildSim(42);
    const replayedHashes = run(replayed, original.log);
    expect(replayedHashes).toEqual(originalHashes);
    expect(hashWorld(replayed.world)).toBe(hashWorld(original.world));
  });

  it("diverges when the seed differs", () => {
    const [last] = run(buildSim(42), script).slice(-1);
    const [other] = run(buildSim(43), script).slice(-1);
    expect(other).not.toBe(last);
  });

  it("diverges when a command changes", () => {
    const changed = script.map((entry, index) =>
      index === 0 && entry.command.type === "move"
        ? { ...entry, command: { ...entry.command, x: entry.command.x - 1 } }
        : entry,
    );
    expect(run(buildSim(42), changed).at(-1)).not.toBe(run(buildSim(42), script).at(-1));
  });

  it("diverges when a command is applied one tick late", () => {
    const late = script.map((entry) => ({ ...entry, tick: entry.tick + 1 }));
    expect(run(buildSim(42), late).at(-1)).not.toBe(run(buildSim(42), script).at(-1));
  });

  it("matches the pinned golden hashes", () => {
    const hashes = run(buildSim(42), script);
    const probes = [0, 9, 19, TICKS - 1];
    expectGolden(
      "replay.scripted",
      atTicks(
        probes,
        probes.map((tick) => hashes[tick] ?? ""),
      ),
    );
  });
});
