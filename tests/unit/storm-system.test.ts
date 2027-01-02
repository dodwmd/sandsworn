import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { installStorm } from "../../src/sim/stormSystem";
import type { StormSchedule } from "../../src/sim/storm";
import { Sim } from "../../src/sim/tick";
import { hashWorld } from "../../src/sim/hash";
import {
  createWorld,
  spawnEntity,
  type EntitySpawn,
  type Player,
  type SimEvent,
} from "../../src/sim/world";
import { EntityKind } from "../../src/sim/defs";
import type { Terrain } from "../../src/sim/terrain";
import { defs, FORT, HALL, HUT, SCOUT } from "./support/fogFixture";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

const WIDTH = 20;
const HEIGHT = 20;

const everywhere: StormSchedule = {
  startTick: 10,
  warningTicks: 5,
  durationTicks: 4,
  unitDirection: { x: fromInt(1), y: 0 },
  speed: 0,
  startOffset: fromInt(100),
  width: fromInt(200),
  damagePerTick: 7,
};

interface Rig {
  readonly sim: Sim;
  unit(x: number, y: number, hp?: number, owner?: number): number;
  structure(def: number, x: number, y: number): number;
  hp(id: number): number;
  run(ticks: number): SimEvent[];
}

function rig(schedules: readonly StormSchedule[], rocks: readonly number[][] = []): Rig {
  const tiles: Terrain[] = new Array<Terrain>(WIDTH * HEIGHT).fill("sand");
  for (const [x, y] of rocks) tiles[y * WIDTH + x] = "rock";
  const sim = new Sim(createWorld({ width: WIDTH, height: HEIGHT, seed: 3, players, tiles }));
  installStorm(sim, schedules, defs);
  const place = (spawn: EntitySpawn): number =>
    spawnEntity(sim.world, { ...spawn, x: fromInt(spawn.x), y: fromInt(spawn.y) });
  return {
    sim,
    unit: (x, y, hp = 100, owner = 0) =>
      place({ def: SCOUT, kind: EntityKind.unit, owner, x, y, hp }),
    structure: (def, x, y) => place({ def, kind: EntityKind.structure, owner: 0, x, y, hp: 500 }),
    hp: (id) => sim.world.store.hp[id],
    run(ticks) {
      const events: SimEvent[] = [];
      for (let i = 0; i < ticks; i++) events.push(...sim.step());
      return events;
    },
  };
}

describe("storm system damage", () => {
  it("hurts an exposed unit by the damage each active tick", () => {
    const r = rig([everywhere]);
    const id = r.unit(5, 5);
    r.run(10);
    expect(r.hp(id)).toBe(100);
    r.run(1);
    expect(r.hp(id)).toBe(93);
    r.run(3);
    expect(r.hp(id)).toBe(72);
  });

  it("does no damage during the warning or after the storm", () => {
    const r = rig([everywhere]);
    const id = r.unit(5, 5);
    r.run(9);
    expect(r.hp(id)).toBe(100);
    r.run(5);
    expect(r.hp(id)).toBe(72);
    r.run(20);
    expect(r.hp(id)).toBe(72);
  });

  it("spares a unit standing on rock but not the sand beside it", () => {
    const r = rig([everywhere], [[3, 3]]);
    const onRock = r.unit(3, 3);
    const onSand = r.unit(4, 3);
    r.run(11);
    expect([r.hp(onRock), r.hp(onSand)]).toEqual([100, 93]);
  });

  it("spares units beside a structure footprint, edges and corners included", () => {
    const r = rig([everywhere]);
    r.structure(FORT, 10, 10);
    const beside = [r.unit(14, 11), r.unit(8, 11), r.unit(11, 14), r.unit(11, 8), r.unit(14, 14)];
    const inside = r.unit(11, 11);
    const far = [r.unit(15, 11), r.unit(7, 10), r.unit(11, 15), r.unit(11, 7), r.unit(15, 15)];
    r.run(11);
    expect([...beside, inside].map((id) => r.hp(id))).toEqual([100, 100, 100, 100, 100, 100]);
    expect(far.map((id) => r.hp(id))).toEqual([93, 93, 93, 93, 93]);
  });

  it("uses each structure's own footprint", () => {
    const r = rig([everywhere]);
    r.structure(HALL, 2, 2);
    r.structure(HUT, 15, 15);
    const hallEnd = r.unit(7, 2);
    const hallBelow = r.unit(4, 3);
    const hallFar = r.unit(4, 5);
    const hutNear = r.unit(16, 16);
    const hutFar = r.unit(18, 15);
    r.run(11);
    expect([hallEnd, hallBelow, hallFar, hutNear, hutFar].map((id) => r.hp(id))).toEqual([
      100, 100, 93, 100, 93,
    ]);
  });

  it("shelters units beside structures at every map edge", () => {
    const r = rig([everywhere]);
    r.structure(HUT, 0, 0);
    r.structure(HUT, WIDTH - 1, HEIGHT - 1);
    const spots = [
      [1, 0],
      [0, 1],
      [1, 1],
      [WIDTH - 2, HEIGHT - 1],
      [WIDTH - 1, HEIGHT - 2],
      [WIDTH - 2, HEIGHT - 2],
    ];
    const ids = spots.map(([x, y]) => r.unit(x, y));
    r.run(11);
    expect(ids.map((id) => r.hp(id))).toEqual([100, 100, 100, 100, 100, 100]);
  });

  it("does not shelter a unit standing on glint", () => {
    const r = rig([everywhere]);
    r.sim.world.grid.setGlint(8, 8, 50);
    const onGlint = r.unit(8, 8);
    r.run(11);
    expect(r.hp(onGlint)).toBe(93);
  });

  it("deals one hit point at a time and never touches a sheltered unit at zero hp", () => {
    const r = rig([{ ...everywhere, damagePerTick: 1 }]);
    r.structure(HUT, 10, 10);
    const exposed = r.unit(5, 5);
    const sheltered = r.unit(11, 10, 0);
    r.run(11);
    expect(r.hp(exposed)).toBe(99);
    expect(r.sim.world.store.isAlive(sheltered)).toBe(true);
  });

  it("only damages units inside the storm band", () => {
    const band: StormSchedule = { ...everywhere, startOffset: fromInt(5), width: fromInt(2) };
    const r = rig([band]);
    const inside = r.unit(5, 0);
    const behind = r.unit(4, 0);
    const behindFront = r.unit(3, 0);
    const ahead = r.unit(6, 0);
    r.run(11);
    expect([inside, behind, behindFront, ahead].map((id) => r.hp(id))).toEqual([93, 93, 100, 100]);
  });

  it("sweeps the band across the map over time", () => {
    const sweep: StormSchedule = {
      ...everywhere,
      speed: fromInt(1),
      startOffset: 0,
      width: fromInt(1),
    };
    const r = rig([{ ...sweep, durationTicks: 20 }]);
    const id = r.unit(3, 0);
    r.run(10 + 3);
    expect(r.hp(id)).toBe(100);
    r.run(1);
    expect(r.hp(id)).toBe(93);
    r.run(1);
    expect(r.hp(id)).toBe(93);
  });

  it("adds up overlapping storms", () => {
    const r = rig([everywhere, { ...everywhere, damagePerTick: 5 }]);
    const id = r.unit(5, 5);
    r.run(11);
    expect(r.hp(id)).toBe(88);
  });

  it("runs a later storm after an earlier one finished", () => {
    const r = rig([everywhere, { ...everywhere, startTick: 30 }]);
    const id = r.unit(5, 5);
    r.run(31);
    expect(r.hp(id)).toBe(100 - 4 * 7 - 7);
  });

  it("does nothing without a schedule", () => {
    const r = rig([]);
    const id = r.unit(5, 5);
    r.run(30);
    expect(r.hp(id)).toBe(100);
  });

  it("leaves structures alone", () => {
    const r = rig([everywhere]);
    const id = r.structure(HUT, 5, 5);
    r.run(15);
    expect(r.hp(id)).toBe(500);
  });

  it("leaves neutral creatures alone", () => {
    const r = rig([everywhere]);
    const wild = r.unit(5, 5, 100, -1);
    const mine = r.unit(6, 5);
    const enemy = r.unit(7, 5, 100, 1);
    r.run(11);
    expect([r.hp(wild), r.hp(mine), r.hp(enemy)]).toEqual([100, 93, 93]);
  });

  it("reads the unit's cell by flooring its fractional position", () => {
    const band: StormSchedule = { ...everywhere, startOffset: fromInt(5), width: fromInt(1) };
    const r = rig([band]);
    const id = r.unit(4, 0);
    r.sim.world.store.x[id] += fromInt(1) - 1;
    r.run(11);
    expect(r.hp(id)).toBe(100);
  });

  it("reads the unit's row by flooring its fractional position", () => {
    const column: StormSchedule = {
      ...everywhere,
      unitDirection: { x: 0, y: fromInt(1) },
      startOffset: fromInt(5),
      width: fromInt(1),
    };
    const r = rig([column]);
    const id = r.unit(0, 4);
    r.sim.world.store.y[id] += fromInt(1) - 1;
    r.run(11);
    expect(r.hp(id)).toBe(100);
  });

  it("fails loudly for a unit outside the grid", () => {
    const r = rig([everywhere]);
    r.unit(WIDTH, 0);
    expect(() => r.run(11)).toThrow(RangeError);
  });
});

describe("storm system outside the active phase", () => {
  it("never reads positions or defs while no storm is active", () => {
    const r = rig([everywhere]);
    r.unit(WIDTH, 0);
    r.structure(99, 3, 3);
    expect(() => r.run(10)).not.toThrow();
  });

  it("never reads positions or defs without any schedule", () => {
    const r = rig([]);
    r.unit(WIDTH, 0);
    r.structure(99, 3, 3);
    expect(() => r.run(20)).not.toThrow();
  });
});

describe("storm deaths", () => {
  it("kills a unit whose hp reaches exactly zero and emits one death event", () => {
    const r = rig([everywhere]);
    const id = r.unit(5, 5, 14);
    const events = r.run(12);
    expect(events.filter((event) => event.type === "unitDied")).toEqual([
      { type: "unitDied", id, owner: 0, x: 5, y: 5 },
    ]);
    expect(r.sim.world.store.isAlive(id)).toBe(false);
  });

  it("keeps a unit alive with one hp left", () => {
    const r = rig([everywhere]);
    const id = r.unit(5, 5, 15);
    const events = r.run(12);
    expect(events.some((event) => event.type === "unitDied")).toBe(false);
    expect(r.hp(id)).toBe(1);
  });

  it("kills on overkill and emits deaths in entity id order", () => {
    const r = rig([everywhere]);
    const first = r.unit(5, 5, 1);
    const second = r.unit(6, 5, 3);
    const events = r.run(11).filter((event) => event.type === "unitDied");
    expect(events).toEqual([
      { type: "unitDied", id: first, owner: 0, x: 5, y: 5 },
      { type: "unitDied", id: second, owner: 0, x: 6, y: 5 },
    ]);
  });

  it("clears the dead unit's path and frees its slot", () => {
    const r = rig([everywhere]);
    const id = r.unit(5, 5, 1);
    r.sim.world.paths.assign(id, [{ x: 6, y: 5 }]);
    r.run(11);
    expect(r.sim.world.paths.has(id)).toBe(false);
    expect(r.sim.world.store.gen[id]).toBe(1);
  });
});

describe("storm determinism", () => {
  function hpTrace(): string[] {
    const r = rig([everywhere], [[3, 3]]);
    r.structure(FORT, 10, 10);
    for (let i = 0; i < 8; i++) r.unit(i * 2, 3 + (i % 3), 20 + i * 5);
    const trace: string[] = [];
    for (let i = 0; i < 20; i++) {
      r.run(1);
      trace.push(hashWorld(r.sim.world));
    }
    return trace;
  }

  it("gives identical worlds when run twice from the same setup", () => {
    expect(hpTrace()).toEqual(hpTrace());
  });
});

describe("storm hit events", () => {
  it("names each unit the storm damages, once per tick, in entity id order", () => {
    const r = rig([everywhere]);
    const first = r.unit(5, 5);
    const second = r.unit(6, 5, 100, 1);
    const events = r.run(11).filter((event) => event.type === "unitStormed");
    expect(events).toEqual([
      { type: "unitStormed", id: first, owner: 0 },
      { type: "unitStormed", id: second, owner: 1 },
    ]);
  });

  it("stays silent before the storm and for a sheltered unit", () => {
    const r = rig([everywhere], [[5, 5]]);
    r.unit(5, 5);
    const exposed = r.unit(8, 8);
    expect(r.run(9)).toEqual([]);
    const events = r.run(3).filter((event) => event.type === "unitStormed");
    expect(events.map((event) => ("id" in event ? event.id : -1))).toEqual([exposed, exposed]);
  });
});
