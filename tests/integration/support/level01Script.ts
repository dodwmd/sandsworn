import type { LoggedCommand } from "../../../src/sim/commands";
import { TICKS_PER_SECOND } from "../../../src/shared/tickRate";

export const SEED = 1;
export const TICK_BUDGET = 40 * 60 * TICKS_PER_SECOND;

export const WIN_SCRIPT: readonly LoggedCommand[] = [
  { tick: 0, player: 0, command: { type: "queueStructure", player: 0, structureId: "barracks" } },
  { tick: 0, player: 0, command: { type: "queueStructure", player: 0, structureId: "factory" } },
  { tick: 0, player: 0, command: { type: "queueStructure", player: 0, structureId: "power" } },
  { tick: 0, player: 0, command: { type: "queueStructure", player: 0, structureId: "barracks" } },
  { tick: 0, player: 0, command: { type: "queueStructure", player: 0, structureId: "factory" } },
  { tick: 5, player: 0, command: { type: "harvest", unitIds: [6, 7], x: 30, y: 72 } },
  { tick: 100, player: 0, command: { type: "placeSlab", player: 0, x: 19, y: 80 } },
  { tick: 100, player: 0, command: { type: "placeSlab", player: 0, x: 20, y: 80 } },
  {
    tick: 264,
    player: 0,
    command: { type: "placeStructure", player: 0, structureId: "barracks", x: 15, y: 76 },
  },
  {
    tick: 791,
    player: 0,
    command: { type: "placeStructure", player: 0, structureId: "factory", x: 9, y: 83 },
  },
  {
    tick: 1002,
    player: 0,
    command: { type: "placeStructure", player: 0, structureId: "power", x: 9, y: 75 },
  },
  {
    tick: 1266,
    player: 0,
    command: { type: "placeStructure", player: 0, structureId: "barracks", x: 13, y: 75 },
  },
  {
    tick: 1793,
    player: 0,
    command: { type: "placeStructure", player: 0, structureId: "factory", x: 13, y: 83 },
  },
  {
    tick: 1850,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 1850,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 1850,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 1850,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 23, unitId: "medium-tank" },
  },
  {
    tick: 1850,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 23, unitId: "medium-tank" },
  },
  {
    tick: 1850,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 23, unitId: "medium-tank" },
  },
  {
    tick: 3500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 3500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 3500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 23, unitId: "artillery" },
  },
  {
    tick: 3500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 21, unitId: "infantry" },
  },
  {
    tick: 3500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 21, unitId: "infantry" },
  },
  {
    tick: 3500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 29, unitId: "infantry" },
  },
  {
    tick: 3500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 29, unitId: "infantry" },
  },
  {
    tick: 5500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 5500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 5500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 23, unitId: "artillery" },
  },
  {
    tick: 5500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 21, unitId: "infantry" },
  },
  {
    tick: 5500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 29, unitId: "infantry" },
  },
  {
    tick: 7500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 7500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 18, unitId: "medium-tank" },
  },
  {
    tick: 7500,
    player: 0,
    command: { type: "queueUnit", player: 0, producerId: 23, unitId: "medium-tank" },
  },
  {
    tick: 9000,
    player: 0,
    command: {
      type: "attackMove",
      unitIds: [
        8, 9, 10, 11, 13, 19, 37, 41, 42, 45, 46, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60,
        61, 62,
      ],
      x: 60,
      y: 32,
    },
  },
  {
    tick: 10500,
    player: 0,
    command: {
      type: "attackMove",
      unitIds: [
        8, 13, 19, 37, 41, 42, 45, 46, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62,
      ],
      x: 82,
      y: 14,
    },
  },
];

export const WIN_TICK = 11524;
export const DEFEAT_TICK = 14104;
