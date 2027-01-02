export interface QueueItem {
  readonly id: number;
  readonly player: number;
  readonly producerId: number;
  readonly producerGen: number;
  readonly index: number;
  readonly cost: number;
  readonly total: number;
  readonly hp: number;
  readonly buildSpeed: number;
  progress: number;
  spent: number;
  ready: boolean;
}

export interface Cell {
  readonly x: number;
  readonly y: number;
}

interface RallyPoint extends Cell {
  readonly gen: number;
}

export interface RepairState {
  readonly gen: number;
  remainder: number;
  paused: boolean;
}

export interface ProductionState {
  nextItemId: number;
  items: QueueItem[];
  readonly rally: Map<number, RallyPoint>;
  readonly repair: Map<number, RepairState>;
}

export const STRUCTURE_QUEUE = -1;

export function createProductionState(): ProductionState {
  return { nextItemId: 0, items: [], rally: new Map(), repair: new Map() };
}
