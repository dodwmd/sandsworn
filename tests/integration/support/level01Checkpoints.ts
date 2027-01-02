import type { Counts } from "./level01Run";

export interface Checkpoint extends Counts {
  readonly tick: number;
}

export const WIN_CHECKPOINTS: readonly Checkpoint[] = [
  {
    tick: 1000,
    structures: { yard: 1, power: 1, refinery: 1, barracks: 1, factory: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 6,
  },
  {
    tick: 2000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 9,
  },
  {
    tick: 3000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 4, "medium-tank": 4 },
    enemyStructures: 12,
  },
  {
    tick: 4000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 8, "medium-tank": 7, artillery: 1 },
    enemyStructures: 12,
  },
  {
    tick: 5000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 8, "medium-tank": 8, artillery: 1 },
    enemyStructures: 12,
  },
  {
    tick: 6000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 10, "medium-tank": 9, artillery: 2 },
    enemyStructures: 12,
  },
  {
    tick: 7000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 10, "medium-tank": 10, artillery: 2 },
    enemyStructures: 12,
  },
  {
    tick: 8000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 10, "medium-tank": 12, artillery: 2 },
    enemyStructures: 12,
  },
  {
    tick: 9000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 10, "medium-tank": 13, artillery: 2 },
    enemyStructures: 12,
  },
  {
    tick: 9500,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 10, "medium-tank": 13, artillery: 2 },
    enemyStructures: 12,
  },
  {
    tick: 10000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 7, "medium-tank": 13, artillery: 2 },
    enemyStructures: 12,
  },
  {
    tick: 10500,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 7, "medium-tank": 13, artillery: 2 },
    enemyStructures: 12,
  },
  {
    tick: 11000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 7, "medium-tank": 11, artillery: 2 },
    enemyStructures: 9,
  },
  {
    tick: 11500,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 3, "medium-tank": 10, artillery: 2 },
    enemyStructures: 2,
  },
  {
    tick: 12000,
    structures: { yard: 1, power: 2, refinery: 1, factory: 2, barracks: 2 },
    units: { harvester: 1, infantry: 3, "medium-tank": 10, artillery: 2 },
    enemyStructures: 0,
  },
];

export const IDLE_CHECKPOINTS: readonly Checkpoint[] = [
  {
    tick: 1000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 6,
  },
  {
    tick: 2000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 9,
  },
  {
    tick: 3000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 4000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 5000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 6000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 7000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 8000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 9000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 10000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 11000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 12000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  {
    tick: 13000,
    structures: { yard: 1, power: 1, refinery: 1 },
    units: { harvester: 2, infantry: 4 },
    enemyStructures: 12,
  },
  { tick: 14000, structures: { yard: 1, refinery: 1 }, units: {}, enemyStructures: 12 },
  { tick: 15000, structures: {}, units: {}, enemyStructures: 12 },
];
