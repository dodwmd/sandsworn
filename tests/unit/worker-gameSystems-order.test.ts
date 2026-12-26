import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { Sim } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";
import { installGameSystems } from "../../src/worker/gameSystems";

describe("installGameSystems", () => {
  it("installs movement then production as systems, and fog as the Sim-owned layer", () => {
    const players = [
      { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
    ];
    const sim = new Sim(createWorld({ width: 8, height: 8, seed: 1, players }));
    installGameSystems(sim, loadGameData(rawGameContent));
    expect(sim.systems).toHaveLength(2);
    expect(sim.handlers).toHaveLength(2);
    expect(sim.fog).toBeDefined();
  });
});
