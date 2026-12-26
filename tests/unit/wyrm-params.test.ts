import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { UnitDefSchema } from "../../src/data/schema";
import { defsInIndexOrder } from "../../src/sim/defs";
import { ONE, fromInt } from "../../src/sim/fixed";
import { installMovement } from "../../src/sim/movement";
import { Sim } from "../../src/sim/tick";
import { Vibration } from "../../src/sim/vibration";
import { createWorld } from "../../src/sim/world";
import { installWyrms } from "../../src/sim/wyrm";
import { wyrmParamsOf, wyrmTable } from "../../src/sim/wyrmParams";
import { FLYER, HUT, PREY, WYRM, SIZE, source, spawnPrey, spawnWyrm } from "./support/wyrmFixture";

describe("wyrmTable", () => {
  it("indexes like the def lookup: structures, then units, null for non-wyrms", () => {
    const table = wyrmTable(source);
    expect(table).toHaveLength(4);
    expect(table[HUT]).toEqual({ params: null, prey: false });
    expect(table[PREY]).toEqual({ params: null, prey: true });
    expect(table[FLYER]).toEqual({ params: null, prey: false });
    expect(table[WYRM]?.prey).toBe(false);
    expect(table[WYRM]?.params).toEqual({
      roamSpeed: ONE / 2,
      huntSpeed: ONE,
      huntRange: 4,
      devourRange: ONE,
      roamRadius: 3,
    });
  });

  it("floors thousandths and radius to whole tiles", () => {
    const table = wyrmTable({
      structures: new Map(),
      units: new Map([
        [
          "w",
          {
            class: "worm",
            wyrm: {
              roamSpeed: 1,
              huntSpeed: 999,
              huntRange: 4999,
              devourRange: 1,
              roamRadius: 2999,
            },
          },
        ],
      ]),
    });
    expect(table[0].params).toEqual({
      roamSpeed: Math.floor(ONE / 1000),
      huntSpeed: Math.floor((999 * ONE) / 1000),
      huntRange: 4,
      devourRange: Math.floor(ONE / 1000),
      roamRadius: 2,
    });
  });

  it("throws for a def beyond the table", () => {
    const table = wyrmTable(source);
    expect(() => wyrmParamsOf(table, table.length)).toThrow(RangeError);
    expect(() => wyrmParamsOf(table, -1)).toThrow(RangeError);
  });

  it("gives the shipped sandwyrm, and only it, wyrm behavior", () => {
    const shippedStructures = new Map(structures.map((def) => [def.id, def]));
    const shippedUnits = new Map(units.map((def) => [def.id, UnitDefSchema.parse(def)]));
    const table = wyrmTable({ structures: shippedStructures, units: shippedUnits });
    const sandwyrm = shippedUnits.get("sandwyrm");
    const index = defsInIndexOrder(shippedStructures, shippedUnits).findIndex(
      (entry) => entry.kind === "unit" && entry.def === sandwyrm,
    );
    expect(table.flatMap((entry, at) => (entry.params === null ? [] : [at]))).toEqual([index]);
    expect(table[index].params).toEqual({
      roamSpeed: Math.floor((400 * ONE) / 1000),
      huntSpeed: Math.floor((900 * ONE) / 1000),
      huntRange: 20,
      devourRange: Math.floor((1500 * ONE) / 1000),
      roamRadius: 8,
    });
  });
});

describe("shipped prey eligibility", () => {
  const shippedUnits = new Map(units.map((def) => [def.id, UnitDefSchema.parse(def)]));
  const shippedStructures = new Map(structures.map((def) => [def.id, def]));
  const table = wyrmTable({ structures: shippedStructures, units: shippedUnits });
  const preyOf = (id: string): boolean => {
    const def = shippedUnits.get(id);
    const index = defsInIndexOrder(shippedStructures, shippedUnits).findIndex(
      (entry) => entry.kind === "unit" && entry.def === def,
    );
    return table[index].prey;
  };

  it("makes the lifter an air def that is not prey, and the harvester prey", () => {
    expect(shippedUnits.get("lifter")?.class).toBe("air");
    expect(preyOf("lifter")).toBe(false);
    expect(shippedUnits.get("harvester")?.class).toBe("harvester");
    expect(preyOf("harvester")).toBe(true);
    expect(preyOf("sandwyrm")).toBe(false);
  });

  it("makes every shipped non-air, non-worm unit prey and no structure prey", () => {
    for (const [id, def] of shippedUnits)
      expect(preyOf(id), id).toBe(def.class !== "air" && def.class !== "worm");
    const structureEntries = table.slice(0, shippedStructures.size);
    expect(structureEntries.every((entry) => !entry.prey)).toBe(true);
  });
});

describe("installWyrms", () => {
  it("pushes one system and no command handler", () => {
    const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 1, players: [] }));
    installWyrms(sim, wyrmTable(source), new Vibration(SIZE, SIZE));
    expect([sim.systems.length, sim.handlers.length]).toEqual([1, 0]);
  });

  it("runs beside the movement system without being moved by it", () => {
    const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 1, players: [] }));
    installMovement(sim, new Int32Array(wyrmTable(source).length), []);
    const vibration = new Vibration(SIZE, SIZE);
    installWyrms(sim, wyrmTable(source), vibration);
    const id = spawnWyrm(sim, 2, 6);
    const prey = spawnPrey(sim, 9, 9);
    vibration.emit(9, 6, 100);
    sim.step();
    expect(sim.world.store.x[id]).toBe(fromInt(2) + ONE);
    expect(sim.world.store.isAlive(prey)).toBe(true);
  });
});
