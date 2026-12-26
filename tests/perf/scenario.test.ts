import { describe, expect, it } from "vitest";
import { buildScenario, queryNeighbours, scenarioChecksum, routeAll, vibrateAll } from "./scenario";

const SMALL = { width: 40, height: 24, units: 30, seed: 7 };

describe("benchmark scenario", () => {
  it("defaults to 300 units on a 96x96 grid", () => {
    const { world, sources } = buildScenario({ seed: 5 });
    expect(world.grid.width).toBe(96);
    expect(world.grid.height).toBe(96);
    expect(sources).toHaveLength(300);
  });

  it("builds a non-square map with the requested unit count", () => {
    const { world, sources } = buildScenario(SMALL);
    expect(world.grid.width).toBe(40);
    expect(world.grid.height).toBe(24);
    expect(sources).toHaveLength(30);
  });

  it("gives the same checksum for the same seed", () => {
    expect(scenarioChecksum(buildScenario(SMALL))).toBe(scenarioChecksum(buildScenario(SMALL)));
  });

  it("gives a different checksum for a different seed", () => {
    const other = buildScenario({ ...SMALL, seed: 8 });
    expect(scenarioChecksum(other)).not.toBe(scenarioChecksum(buildScenario(SMALL)));
  });

  it("keeps every unit inside the map on walkable terrain", () => {
    const { world, sources } = buildScenario(SMALL);
    for (const unit of sources) {
      expect(world.grid.inBounds(unit.x, unit.y)).toBe(true);
      expect(world.grid.terrain(unit.x, unit.y)).not.toBe("rock");
    }
  });

  it("routes every unit to a reachable goal", () => {
    const scenario = buildScenario(SMALL);
    expect(routeAll(scenario).reachable).toBe(30);
    expect(routeAll(scenario).totalSteps).toBeGreaterThan(30);
  });

  it("does not count a unit whose goal is walled in", () => {
    const scenario = buildScenario(SMALL);
    const { goalX, goalY } = scenario.sources[0];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const inside = scenario.world.grid.inBounds(goalX + dx, goalY + dy);
        if ((dx !== 0 || dy !== 0) && inside) {
          scenario.world.grid.setTerrain(goalX + dx, goalY + dy, "rock");
        }
      }
    }
    expect(routeAll(scenario).reachable).toBe(29);
  });

  it("finds each unit in its own radius query", () => {
    expect(queryNeighbours(buildScenario(SMALL), 3).found).toBeGreaterThanOrEqual(30);
  });

  it("vibration touches cells and reports the peak", () => {
    const { peak, litCells } = vibrateAll(buildScenario(SMALL));
    expect(peak).toBeGreaterThan(0);
    expect(litCells).toBeGreaterThan(30);
  });

  it("pins the seed-7 workload (update when spatial, pathfinding or vibration rules change on purpose)", () => {
    const scenario = buildScenario(SMALL);
    expect(scenarioChecksum(scenario)).toBe(1100561330);
    expect(queryNeighbours(scenario, 3)).toEqual({ found: 54 });
    expect(routeAll(scenario)).toEqual({ reachable: 30, totalSteps: 490 });
    expect(vibrateAll(scenario)).toEqual({ peak: 211, litCells: 889 });
  });
});
