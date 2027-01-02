import { TICKS_PER_SECOND } from "../../../src/shared/tickRate";
import type { ProducerSelector, ScriptStep } from "./level01Run";

export const SEED = 1;
export const TICK_BUDGET = 40 * 60 * TICKS_PER_SECOND;

const BARRACKS_A: ProducerSelector = { def: "barracks", nth: 0 };
const BARRACKS_B: ProducerSelector = { def: "barracks", nth: 1 };
const FACTORY_A: ProducerSelector = { def: "factory", nth: 0 };
const FACTORY_B: ProducerSelector = { def: "factory", nth: 1 };

const build = (tick: number, structureId: string): ScriptStep => ({
  tick,
  command: { type: "queueStructure", player: 0, structureId },
});
const place = (tick: number, structureId: string, x: number, y: number): ScriptStep => ({
  tick,
  command: { type: "placeStructure", player: 0, structureId, x, y },
});
const train = (tick: number, producer: ProducerSelector, unitId: string): ScriptStep => ({
  tick,
  producer,
  command: { type: "queueUnit", player: 0, unitId },
});
const attackMove = (tick: number, x: number, y: number): ScriptStep => ({
  tick,
  units: "fighters",
  command: { type: "attackMove", x, y },
});

/**
 * Meridian against the Tessarine AI: a fuller base, a tank and artillery army staged at (60,32), then an
 * attack on the enemy base. It never defends the base against the AI's later waves (see #612 and #619).
 */
export const WIN_SCRIPT: readonly ScriptStep[] = [
  build(0, "barracks"),
  build(0, "factory"),
  build(0, "power"),
  build(0, "barracks"),
  build(0, "factory"),
  { tick: 5, units: "harvesters", command: { type: "harvest", x: 30, y: 72 } },
  { tick: 100, command: { type: "placeSlab", player: 0, x: 19, y: 80 } },
  place(264, "barracks", 15, 76),
  build(270, "emplacement"),
  place(791, "factory", 9, 83),
  place(1002, "power", 9, 75),
  place(1266, "barracks", 13, 75),
  place(1793, "factory", 13, 83),
  train(1850, FACTORY_A, "medium-tank"),
  train(1850, FACTORY_A, "medium-tank"),
  train(1850, FACTORY_A, "medium-tank"),
  train(1850, FACTORY_B, "medium-tank"),
  train(1850, FACTORY_B, "medium-tank"),
  train(1850, FACTORY_B, "medium-tank"),
  place(2109, "emplacement", 19, 80),
  train(3500, FACTORY_A, "medium-tank"),
  train(3500, FACTORY_A, "medium-tank"),
  train(3500, FACTORY_B, "artillery"),
  train(3500, BARRACKS_A, "infantry"),
  train(3500, BARRACKS_A, "infantry"),
  train(3500, BARRACKS_B, "infantry"),
  train(3500, BARRACKS_B, "infantry"),
  train(5500, FACTORY_A, "medium-tank"),
  train(5500, FACTORY_A, "medium-tank"),
  train(5500, FACTORY_B, "artillery"),
  train(7500, FACTORY_A, "medium-tank"),
  train(7500, FACTORY_A, "medium-tank"),
  train(7500, FACTORY_B, "artillery"),
  attackMove(9000, 60, 32),
  attackMove(10500, 82, 14),
];
