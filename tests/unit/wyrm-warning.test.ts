import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import type { SimEvent } from "../../src/sim/world";
import { rig, spawnHut, spawnPrey, spawnWyrm, type Rig } from "./support/wyrmFixture";

const NEUTRAL = -1;
const FAR_Y = 11;

function warnings(events: readonly SimEvent[]): SimEvent[] {
  return events.filter((event) => event.type === "wyrmWarning");
}

function huntingRig(): Rig {
  const result = rig();
  spawnWyrm(result.sim, 2, 6);
  result.vibration.emit(6, 6, 200);
  return result;
}

describe("wyrm warning", () => {
  it("warns once with the wyrm tile when it hunts within range of a player unit", () => {
    const { sim } = huntingRig();
    const prey = spawnPrey(sim, 3, 8);
    expect(warnings(sim.step())).toEqual([
      { type: "wyrmWarning", owner: 0, assetId: prey, x: 3, y: 6 },
    ]);
    expect(warnings(sim.step())).toEqual([]);
  });

  it("names the seat that owns the threatened asset, whichever seat it is", () => {
    const { sim } = huntingRig();
    sim.world.players.push({
      id: 1,
      factionId: "b",
      supplies: 0,
      powerProduced: 0,
      powerUsed: 0,
      isAI: false,
    });
    const prey = spawnPrey(sim, 3, 8);
    sim.world.store.owner[prey] = 1;
    expect(warnings(sim.step())).toEqual([
      { type: "wyrmWarning", owner: 1, assetId: prey, x: 3, y: 6 },
    ]);
  });

  it("counts a player structure as an asset", () => {
    const { sim } = huntingRig();
    spawnHut(sim, 3, 8);
    expect(warnings(sim.step())).toHaveLength(1);
  });

  it("is silent when the nearest asset is beyond the warning range", () => {
    const { sim } = huntingRig();
    spawnPrey(sim, 3, FAR_Y);
    expect(warnings(sim.step())).toEqual([]);
  });

  it.each([
    { axis: "x", out: [7, 6], edge: [6, 6] },
    { axis: "y below", out: [3, 10], edge: [3, 9] },
    { axis: "y above", out: [3, 2], edge: [3, 3] },
  ])("range edge on $axis: silent one tile past the range, warns exactly on it", (tiles) => {
    const outside = huntingRig();
    spawnPrey(outside.sim, tiles.out[0], tiles.out[1]);
    expect(warnings(outside.sim.step())).toEqual([]);
    const inside = huntingRig();
    spawnPrey(inside.sim, tiles.edge[0], tiles.edge[1]);
    expect(warnings(inside.sim.step())).toHaveLength(1);
  });

  it("is silent while roaming within range of an asset", () => {
    const { sim } = rig();
    spawnWyrm(sim, 2, 6);
    spawnPrey(sim, 2, 8);
    const seen = Array.from({ length: 5 }, () => warnings(sim.step()).length);
    expect(seen).toEqual([0, 0, 0, 0, 0]);
  });

  it("ignores assets owned by the AI player and neutral entities", () => {
    const { sim } = huntingRig();
    sim.world.players.push({
      id: 1,
      factionId: "b",
      supplies: 0,
      powerProduced: 0,
      powerUsed: 0,
      isAI: true,
    });
    const enemy = spawnPrey(sim, 3, 8);
    sim.world.store.owner[enemy] = 1;
    const neutral = spawnPrey(sim, 4, 8);
    sim.world.store.owner[neutral] = NEUTRAL;
    const enemyHut = spawnHut(sim, 3, 7);
    sim.world.store.owner[enemyHut] = 1;
    const neutralHut = spawnHut(sim, 4, 7);
    sim.world.store.owner[neutralHut] = NEUTRAL;
    expect(warnings(sim.step())).toEqual([]);
  });

  describe("when the human player is not player 0", () => {
    const HUMAN = 5;

    function twoPlayerRig(): Rig {
      const result = huntingRig();
      const base = { factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0 };
      result.sim.world.players.splice(
        0,
        1,
        { ...base, id: 0, isAI: true },
        { ...base, id: HUMAN, isAI: false },
      );
      return result;
    }

    it("is silent for assets owned by an AI player with id 0", () => {
      const { sim } = twoPlayerRig();
      spawnPrey(sim, 3, 8);
      spawnHut(sim, 3, 7);
      expect(warnings(sim.step())).toEqual([]);
    });

    it("warns for a unit and for a structure owned by the human player", () => {
      const unit = twoPlayerRig();
      unit.sim.world.store.owner[spawnPrey(unit.sim, 3, 8)] = HUMAN;
      expect(warnings(unit.sim.step())).toHaveLength(1);
      const structure = twoPlayerRig();
      structure.sim.world.store.owner[spawnHut(structure.sim, 3, 8)] = HUMAN;
      expect(warnings(structure.sim.step())).toHaveLength(1);
    });
  });

  it("warns again after the condition lapses and returns", () => {
    const { sim } = huntingRig();
    const prey = spawnPrey(sim, 3, 8);
    expect(warnings(sim.step())).toHaveLength(1);
    sim.world.store.y[prey] = fromInt(FAR_Y);
    expect(warnings(sim.step())).toEqual([]);
    sim.world.store.y[prey] = fromInt(8);
    expect(warnings(sim.step())).toHaveLength(1);
  });

  it("warns for each hunting wyrm separately", () => {
    const { sim, vibration } = huntingRig();
    spawnWyrm(sim, 8, 6);
    vibration.emit(10, 6, 200);
    spawnPrey(sim, 3, 8);
    spawnPrey(sim, 9, 8);
    expect(warnings(sim.step())).toHaveLength(2);
  });
});
