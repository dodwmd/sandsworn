import { describe, expect, it } from "vitest";
import {
  type Scenario,
  buildScenario,
  queryNeighbours,
  scenarioChecksum,
  routeAll,
  vibrateAll,
} from "./scenario";

function firstRockTile({ world }: Scenario): { x: number; y: number } {
  for (let y = 0; y < world.grid.height; y++) {
    for (let x = 0; x < world.grid.width; x++) {
      if (world.grid.terrain(x, y) === "rock") return { x, y };
    }
  }
  throw new Error("scenario has no rock tile");
}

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

  it("does not count a unit whose goal is on rock", () => {
    const scenario = buildScenario(SMALL);
    const { x, y } = firstRockTile(scenario);
    const [first, ...rest] = scenario.sources;
    const blocked = { ...scenario, sources: [{ ...first, goalX: x, goalY: y }, ...rest] };
    expect(routeAll(blocked).reachable).toBe(routeAll(scenario).reachable - 1);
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
