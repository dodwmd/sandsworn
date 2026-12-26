import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { Sim } from "../../src/sim/tick";
import { createWorld, spawnEntity } from "../../src/sim/world";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const COMPLETION_TICK = 126;
const PARKED_ON_EXIT = { x: 8, y: 3 };
const PARKED_DESTINATION = { x: 2, y: 3 };
const SPAWN_AFTER_MOVEMENT = { x: 8, y: 3 };

function newSim(): Sim {
  const players = [
    { id: 0, factionId: "meridian", supplies: 5000, powerProduced: 0, powerUsed: 0, isAI: false },
  ];
  const sim = new Sim(createWorld({ width: 32, height: 32, seed: 1, players }));
  installGameSystems(sim, data);
  return sim;
}

function place(sim: Sim, id: string, x: number, y: number): number {
  const structure = defs.structure(id);
  const unit = defs.unit(id);
  const entry = structure ?? unit;
  if (!entry) throw new Error(`shipped data has no definition '${id}'`);
  return spawnEntity(sim.world, {
    def: entry.index,
    kind: structure ? EntityKind.structure : EntityKind.unit,
    owner: 0,
    x: fromInt(x),
    y: fromInt(y),
    hp: entry.def.hp,
  });
}

function infantryOtherThan(sim: Sim, parked: number): number[] {
  const index = defs.unit("infantry")?.index;
  return [...sim.world.store.alive()].filter(
    (id) => id !== parked && sim.world.store.def[id] === index,
  );
}

describe("installGameSystems", () => {
  it("installs movement and production once each and the Sim-owned fog layer", () => {
    const sim = newSim();
    expect(sim.systems).toHaveLength(2);
    expect(sim.handlers).toHaveLength(2);
    expect(sim.fog).toBeDefined();
  });

  it("runs movement before production: a unit spawns onto the tiles left after this tick's movement", () => {
    const sim = newSim();
    place(sim, "power", 1, 1);
    const barracks = place(sim, "barracks", 8, 1);
    const parked = place(sim, "infantry", PARKED_ON_EXIT.x, PARKED_ON_EXIT.y);
    sim.submit({ type: "queueUnit", player: 0, producerId: barracks, unitId: "infantry" }, 0);
    for (let tick = 0; tick < COMPLETION_TICK + 10; tick++) {
      if (tick === COMPLETION_TICK) {
        sim.submit({ type: "move", unitIds: [parked], ...PARKED_DESTINATION }, 0);
      }
      sim.step();
    }
    const [spawned, ...others] = infantryOtherThan(sim, parked);
    expect(others).toEqual([]);
    expect({ x: toInt(sim.world.store.x[spawned]), y: toInt(sim.world.store.y[spawned]) }).toEqual(
      SPAWN_AFTER_MOVEMENT,
    );
  });
});
