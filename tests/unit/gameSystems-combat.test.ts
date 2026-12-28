import { describe, expect, it } from "vitest";
import type { GameData } from "../../src/data/loader";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { createWorld, type Player } from "../../src/sim/world";
import { data, defs, withWeapon } from "./support/combatFixture";
import { requireLevel, spawnShipped } from "./support/shippedData";

const PLAYERS: Player[] = [
  { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "tessarine", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

function newSim(gameData: GameData = data): Sim {
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players: PLAYERS }));
  installGameSystems(sim, gameData, requireLevel(gameData, "level-01"));
  return sim;
}

function placer(sim: Sim): (id: string, owner: number, x: number, y: number) => number {
  return (id, owner, x, y) => spawnShipped(sim, defs, id, { owner, x, y });
}

describe("combat in the canonical system order", () => {
  it("fires a unit that movement brings into range on the same tick (combat after movement)", () => {
    const sim = newSim(withWeapon("infantry", { range: 3480 }));
    const place = placer(sim);
    const walker = place("infantry", 0, 5, 5);
    const enemy = place("infantry", 1, 9, 5);
    sim.submit({ type: "attackMove", unitIds: [walker], x: 7, y: 5 }, 0);
    sim.step();
    expect(sim.world.store.hp[enemy]).toBe(80 - 7);
  });

  it("does not fire a unit a wyrm devoured this tick (combat after wyrms)", () => {
    const sim = newSim();
    const place = placer(sim);
    const wyrm = place("sandwyrm", 0, 10, 10);
    sim.world.store.owner[wyrm] = -1;
    const prey = place("infantry", 0, 10, 11);
    const enemy = place("infantry", 1, 13, 11);
    const events = sim.step();
    expect(events).toContainEqual(
      expect.objectContaining({ type: "unitDevoured", id: prey, owner: 0 }),
    );
    expect(sim.world.store.hp[enemy]).toBe(80);
  });

  it("emits victory on the tick of the last kill (victory after combat)", () => {
    const sim = newSim();
    const place = placer(sim);
    place("yard", 0, 20, 22);
    const yard = place("yard", 1, 10, 8);
    sim.world.store.hp[yard] = 1;
    place("infantry", 0, 6, 9);
    expect(sim.step()).toContainEqual({ type: "victory", player: 0 });
  });
});
