import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { UnitDefSchema } from "../../src/data/schema";
import { ONE, fromInt } from "../../src/sim/fixed";
import { defIndexOf } from "./support/defIndex";
import { NO_FLIERS } from "./support/noFliers";
import { installMovement } from "../../src/sim/movement";
import { Sim } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";
import { installWyrms } from "../../src/sim/wyrm/wyrm";
import {
  requireWyrmParams,
  warningRangeOf,
  wyrmParamsOf,
  wyrmTable,
} from "../../src/sim/wyrm/wyrmParams";
import {
  FLYER,
  HUT,
  PREY,
  WARNING_RANGE,
  WYRM,
  SIZE,
  source,
  spawnPrey,
  spawnWyrm,
} from "./support/wyrmFixture";

const shippedData = loadGameData(rawGameContent);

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
      devourCooldown: 1,
      submergeTicks: 5,
      respawnMinPlayerDistance: 0,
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
              devourCooldown: 7,
              submergeTicks: 9,
              respawnMinPlayerDistance: 13,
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
      devourCooldown: 7,
      submergeTicks: 9,
      respawnMinPlayerDistance: 13,
    });
  });

  it("throws for a def beyond the table", () => {
    const table = wyrmTable(source);
    expect(() => wyrmParamsOf(table, table.length)).toThrow(RangeError);
    expect(() => wyrmParamsOf(table, -1)).toThrow(RangeError);
  });

  it("requires wyrm params and names a def that has none", () => {
    const table = wyrmTable(source);
    expect(requireWyrmParams(table, WYRM)).toEqual(table[WYRM].params);
    expect(() => requireWyrmParams(table, PREY)).toThrow(`def ${String(PREY)} is not a wyrm`);
  });

  it("gives the shipped sandwyrm, and only it, wyrm behavior", () => {
    const shippedStructures = new Map(structures.map((def) => [def.id, def]));
    const shippedUnits = new Map(units.map((def) => [def.id, UnitDefSchema.parse(def)]));
    const table = wyrmTable({ structures: shippedStructures, units: shippedUnits });
    const index = defIndexOf(shippedData, "sandwyrm");
    expect(table.flatMap((entry, at) => (entry.params === null ? [] : [at]))).toEqual([index]);
    expect(table[index].params).toEqual({
      roamSpeed: Math.floor((15 * ONE) / 1000),
      huntSpeed: Math.floor((30 * ONE) / 1000),
      huntRange: 20,
      devourRange: Math.floor((1500 * ONE) / 1000),
      roamRadius: 8,
      devourCooldown: 100,
      submergeTicks: 600,
      respawnMinPlayerDistance: 24,
    });
  });
});

describe("shipped prey eligibility", () => {
  const shippedUnits = new Map(units.map((def) => [def.id, UnitDefSchema.parse(def)]));
  const shippedStructures = new Map(structures.map((def) => [def.id, def]));
  const table = wyrmTable({ structures: shippedStructures, units: shippedUnits });
  const preyOf = (id: string): boolean => {
    return table[defIndexOf(shippedData, id)].prey;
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
    installWyrms(sim, wyrmTable(source), WARNING_RANGE);
    expect([sim.systems.length, sim.handlers.length]).toEqual([1, 0]);
  });

  it("runs beside the movement system without being moved by it", () => {
    const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 1, players: [] }));
    installMovement(sim, new Int32Array(wyrmTable(source).length), [], NO_FLIERS);
    const { vibration } = sim.world;
    installWyrms(sim, wyrmTable(source), WARNING_RANGE);
    const id = spawnWyrm(sim, 2, 6);
    const prey = spawnPrey(sim, 9, 9);
    vibration.emit(9, 6, 100);
    sim.step();
    expect(sim.world.store.x[id]).toBe(fromInt(2) + ONE);
    expect(sim.world.store.isAlive(prey)).toBe(true);
  });
});

describe("warningRangeOf", () => {
  it("converts thousandths of a tile to fixed point", () => {
    expect(warningRangeOf({ warningRange: 12000 })).toBe(12 * ONE);
    expect(warningRangeOf({ warningRange: 1 })).toBe(Math.floor(ONE / 1000));
  });

  it("throws when the level declares no warning range", () => {
    expect(() => warningRangeOf({})).toThrow(RangeError);
  });
});
