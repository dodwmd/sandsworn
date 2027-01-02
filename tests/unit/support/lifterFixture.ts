import { EntityKind, createDefLookup } from "../../../src/sim/defs";
import { ONE, fromInt } from "../../../src/sim/fixed";
import { installLifter } from "../../../src/sim/lift/lifter";
import { liftTable } from "../../../src/sim/lift/liftTable";
import { flierLookup } from "../../../src/sim/fliers";
import { installFlight } from "../../../src/sim/flight";
import { installMovement } from "../../../src/sim/movement";
import type { Terrain } from "../../../src/sim/terrain";
import { Sim } from "../../../src/sim/tick";
import { installVibration } from "../../../src/sim/wyrm/vibrationEmitter";
import { createWorld, spawnEntity, type Player, type SimEvent } from "../../../src/sim/world";
import { installWyrms } from "../../../src/sim/wyrm/wyrm";
import { wyrmTable } from "../../../src/sim/wyrm/wyrmParams";
import { structure, unit } from "./defBuilders";
import { defIndexOf } from "./defIndex";
import { fixtureBehavior } from "./wyrmFixture";

const WIDTH = 16;
const HEIGHT = 12;
export const LIFTER_SPEED = ONE + ONE / 2;
const MOVE_VIBRATION = 40;

const tables = {
  factions: new Map(),
  structures: new Map([
    ["hut", structure("hut")],
    ["fort", structure("fort")],
  ]),
  units: new Map([
    ["lifter", unit("lifter", { class: "air", lift: { capacity: 1 } })],
    ["hauler", unit("hauler", { class: "air", lift: { capacity: 2 } })],
    ["tank", unit("tank", { class: "vehicle" })],
    ["harvester", unit("harvester", { class: "harvester" })],
    ["grunt", unit("grunt", { class: "infantry" })],
    ["wyrm", unit("wyrm", { class: "worm", wyrm: fixtureBehavior })],
    ["scout", unit("scout", { class: "air" })],
  ]),
};

const fixtureDefs = createDefLookup(tables);
const defCount = tables.structures.size + tables.units.size;

export const DEFS = {
  hut: defIndexOf(tables, "hut"),
  fort: defIndexOf(tables, "fort"),
  lifter: defIndexOf(tables, "lifter"),
  hauler: defIndexOf(tables, "hauler"),
  tank: defIndexOf(tables, "tank"),
  harvester: defIndexOf(tables, "harvester"),
  grunt: defIndexOf(tables, "grunt"),
  wyrm: defIndexOf(tables, "wyrm"),
  scout: defIndexOf(tables, "scout"),
} as const;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

function speeds(): Int32Array {
  const table = new Int32Array(defCount);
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
  const wyrms = wyrmTable(tables);
  const isFlier = flierLookup(fixtureDefs);
  installMovement(sim, speeds(), footprints, isFlier);
  installFlight(sim, speeds(), isFlier);
  installLifter(sim, liftTable(tables), speeds(), { footprints, isFlier });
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
  installVibration(sim, wyrmTable(tables), MOVE_VIBRATION);
  return sim;
}

export const LIFT_TABLE = liftTable(tables);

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
