import { EntityKind, defsInIndexOrder } from "../../../src/sim/defs";
import { ONE, fromInt } from "../../../src/sim/fixed";
import { installLifter } from "../../../src/sim/lifter";
import { liftTable, type LiftSource } from "../../../src/sim/liftTable";
import { flierLookup } from "../../../src/sim/fliers";
import { installFlight } from "../../../src/sim/flight";
import { installMovement } from "../../../src/sim/movement";
import type { Terrain } from "../../../src/sim/terrain";
import { Sim } from "../../../src/sim/tick";
import { installVibration } from "../../../src/sim/vibrationEmitter";
import { createWorld, spawnEntity, type Player, type SimEvent } from "../../../src/sim/world";
import { installWyrms } from "../../../src/sim/wyrm";
import { wyrmTable, type WyrmSource } from "../../../src/sim/wyrmParams";
import { fixtureBehavior } from "./wyrmFixture";

const WIDTH = 16;
const HEIGHT = 12;
export const LIFTER_SPEED = ONE + ONE / 2;
const MOVE_VIBRATION = 40;

const source: LiftSource & WyrmSource = {
  structures: new Map([
    ["hut", {}],
    ["fort", {}],
  ]),
  units: new Map([
    ["lifter", { class: "air", lift: { capacity: 1 } }],
    ["hauler", { class: "air", lift: { capacity: 2 } }],
    ["tank", { class: "vehicle" }],
    ["harvester", { class: "harvester" }],
    ["grunt", { class: "infantry" }],
    ["wyrm", { class: "worm", wyrm: fixtureBehavior }],
    ["scout", { class: "air" }],
  ]),
};

const order = defsInIndexOrder(source.structures, source.units);

function defIndex(id: string): number {
  const def = source.units.get(id);
  const index = order.findIndex((entry) => entry.kind === "unit" && entry.def === def);
  if (index < 0) throw new RangeError(`fixture has no unit ${id}`);
  return index;
}

function structureIndex(id: string): number {
  const def = source.structures.get(id);
  return order.findIndex((entry) => entry.kind === "structure" && entry.def === def);
}

export const DEFS = {
  hut: structureIndex("hut"),
  fort: structureIndex("fort"),
  lifter: defIndex("lifter"),
  hauler: defIndex("hauler"),
  tank: defIndex("tank"),
  harvester: defIndex("harvester"),
  grunt: defIndex("grunt"),
  wyrm: defIndex("wyrm"),
  scout: defIndex("scout"),
} as const;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

const fixtureDefs = {
  unitAt: (index: number): { readonly class: string } | undefined => {
    const entry = order[index];
    return entry.kind === "unit" ? entry.def : undefined;
  },
};

function speeds(): Int32Array {
  const table = new Int32Array(order.length);
  table[DEFS.lifter] = LIFTER_SPEED;
  table[DEFS.hauler] = LIFTER_SPEED;
  table[DEFS.scout] = LIFTER_SPEED;
  table[DEFS.tank] = ONE / 2;
  table[DEFS.harvester] = ONE / 4;
  return table;
}

export function tilesWithRockAt(rocks: readonly (readonly [number, number])[]): Terrain[] {
  const tiles = Array.from({ length: WIDTH * HEIGHT }, (): Terrain => "sand");
  for (const [x, y] of rocks) tiles[y * WIDTH + x] = "rock";
  return tiles;
}

export function liftRig(tiles?: readonly Terrain[], seed = 5): Sim {
  const sim = new Sim(createWorld({ width: WIDTH, height: HEIGHT, seed, players, tiles }));
  const footprints = [
    { w: 1, h: 1 },
    { w: 2, h: 2 },
  ];
  const wyrms = wyrmTable(source);
  const isFlier = flierLookup(fixtureDefs);
  installMovement(sim, speeds(), footprints, isFlier);
  installFlight(sim, speeds(), isFlier);
  installLifter(sim, liftTable(source), speeds(), { footprints, isFlier });
  installVibration(sim, wyrms, MOVE_VIBRATION);
  installWyrms(sim, wyrms, fromInt(3));
  return sim;
}

function spawnOwned(sim: Sim, def: number, at: { x: number; y: number }, owner: number): number {
  const isStructure = def === DEFS.hut || def === DEFS.fort;
  const kind = isStructure ? EntityKind.structure : EntityKind.unit;
  const [x, y] = [fromInt(at.x), fromInt(at.y)];
  return spawnEntity(sim.world, { def, kind, owner, x, y, hp: 9 });
}

export function vibrationRig(): Sim {
  const sim = new Sim(createWorld({ width: WIDTH, height: HEIGHT, seed: 5, players }));
  installVibration(sim, wyrmTable(source), MOVE_VIBRATION);
  return sim;
}

export const LIFT_TABLE = liftTable(source);

export function spawn(sim: Sim, def: number, x: number, y: number): number {
  return spawnOwned(sim, def, { x, y }, 0);
}

export function spawnEnemy(sim: Sim, def: number, x: number, y: number): number {
  return spawnOwned(sim, def, { x, y }, 1);
}

export function spawnWyrm(sim: Sim, x: number, y: number): number {
  return spawnOwned(sim, DEFS.wyrm, { x, y }, -1);
}

export function stepTimes(sim: Sim, ticks: number): SimEvent[] {
  return Array.from({ length: ticks }, () => sim.step()).flat();
}

export function rejections(events: readonly SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

export interface Scene {
  sim: Sim;
  lifter: number;
  tank: number;
}

export function pickupScene(): Scene {
  const sim = liftRig();
  const lifter = spawn(sim, DEFS.lifter, 2, 3);
  const tank = spawn(sim, DEFS.tank, 9, 5);
  return { sim, lifter, tank };
}

export function carryingScene(rocks: readonly (readonly [number, number])[] = []): Scene {
  const sim = liftRig(tilesWithRockAt(rocks));
  const lifter = spawn(sim, DEFS.lifter, 8, 5);
  const tank = spawn(sim, DEFS.tank, 8, 5);
  sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
  sim.step();
  return { sim, lifter, tank };
}
