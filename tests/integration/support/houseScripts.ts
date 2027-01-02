import { level01 } from "./houseData";
import type { HouseScript } from "./houseView";

const { playerStart, glintFields, enemy } = level01;
const distanceFromStart = (field: { x: number; y: number }): number =>
  Math.max(Math.abs(field.x - playerStart.x), Math.abs(field.y - playerStart.y));
const FIELDS = glintFields
  .map(({ x, y }) => ({ x, y }))
  .sort((a, b) => distanceFromStart(a) - distanceFromStart(b));
const ENEMY_YARD = { x: enemy.start.x, y: enemy.start.y };
const BASE = {
  harvesters: 4,
  fields: FIELDS,
  firstArmy: 12,
  homeGuard: 12,
  firstLaunchTick: 24000,
  rally: { x: 18, y: 84 },
  staging: { x: 62, y: 30 },
  target: ENEMY_YARD,
} as const;

const TESSARINE_LAUNCH_TICK = 23000;

export const HOUSE_SCRIPTS: Readonly<Record<string, HouseScript>> = {
  meridian: {
    ...BASE,
    structures: ["barracks", "factory", "meridian-slab-works", "emplacement"],
    sites: {
      barracks: { x: 9, y: 75 },
      factory: { x: 11, y: 75 },
      "meridian-slab-works": { x: 14, y: 75 },
      emplacement: { x: 17, y: 75 },
    },
    army: ["infantry", "medium-tank", "meridian-rampart-guard", "meridian-bulwark-tank"],
    waveSize: 20,
  },
  tessarine: {
    ...BASE,
    firstLaunchTick: TESSARINE_LAUNCH_TICK,
    structures: [
      "barracks",
      "tessarine-dust-sail",
      "tessarine-caravan-post",
      "factory",
      "emplacement",
    ],
    sites: {
      barracks: { x: 9, y: 75 },
      "tessarine-dust-sail": { x: 11, y: 75 },
      "tessarine-caravan-post": { x: 13, y: 75 },
      factory: { x: 15, y: 75 },
      emplacement: { x: 16, y: 77 },
    },
    army: [
      "infantry",
      "tessarine-ridge-skiff",
      "tessarine-gale-marksman",
      "medium-tank",
      "artillery",
    ],
    waveSize: 20,
  },
};
