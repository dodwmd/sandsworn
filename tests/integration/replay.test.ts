import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { buildSim, run, script, TICKS } from "./support/replayScenario";

describe("replay determinism", () => {
  it("produces identical per-tick hashes for the same seed and commands", () => {
    expect(run(buildSim(42), script)).toEqual(run(buildSim(42), script));
  });

  it("applies every scripted command and changes state each tick it moves", () => {
    const sim = buildSim(42);
    const hashes = run(sim, script);
    expect(sim.log).toHaveLength(script.length);
    expect(new Set(hashes).size).toBe(TICKS);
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
    expect([hashes[0], hashes[9], hashes[19], hashes[TICKS - 1]]).toEqual([
      "2a5a0353",
      "61e26499",
      "f3199b5e",
      "4697f1a0",
    ]);
  });
});
