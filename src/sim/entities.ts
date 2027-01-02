import { toInt } from "./fixed";
import type { Point } from "./pathfinding";

type NumericArray = Int32Array | Uint16Array | Uint8Array | Int8Array;

export class EntityStore {
  readonly aliveFlags: Uint8Array;
  readonly gen: Uint16Array;
  readonly def: Int32Array;
  readonly kind: Uint8Array;
  readonly owner: Int8Array;
  readonly x: Int32Array;
  readonly y: Int32Array;
  readonly hp: Int32Array;
  readonly order: Uint8Array;
  readonly targetId: Int32Array;
  readonly destX: Int32Array;
  readonly destY: Int32Array;
  readonly cooldown: Int32Array;
  readonly cargo: Int32Array;
  readonly state: Uint8Array;
  readonly timer: Int32Array;
  readonly retries: Uint8Array;
  readonly loops: Uint8Array;
  readonly refineryGen: Uint16Array;
  readonly failedFirst: Int32Array;
  readonly failedSecond: Int32Array;
  readonly failedThird: Int32Array;
  readonly stepping: Uint8Array;
  readonly blockedTicks: Uint16Array;
  readonly repaths: Uint8Array;
  readonly carriedBy: Int32Array;
  readonly targetGen: Uint16Array;

  private readonly resetFields: NumericArray[];
  private readonly freeIds: number[] = [];
  private high = 0;

  constructor(readonly capacity: number) {
    this.aliveFlags = new Uint8Array(capacity);
    this.gen = new Uint16Array(capacity);
    this.def = new Int32Array(capacity);
    this.kind = new Uint8Array(capacity);
    this.owner = new Int8Array(capacity);
    this.x = new Int32Array(capacity);
    this.y = new Int32Array(capacity);
    this.hp = new Int32Array(capacity);
    this.order = new Uint8Array(capacity);
    this.targetId = new Int32Array(capacity).fill(-1);
    this.destX = new Int32Array(capacity);
    this.destY = new Int32Array(capacity);
    this.cooldown = new Int32Array(capacity);
    this.cargo = new Int32Array(capacity);
    this.state = new Uint8Array(capacity);
    this.timer = new Int32Array(capacity);
    this.retries = new Uint8Array(capacity);
    this.loops = new Uint8Array(capacity);
    this.refineryGen = new Uint16Array(capacity);
    this.failedFirst = new Int32Array(capacity);
    this.failedSecond = new Int32Array(capacity);
    this.failedThird = new Int32Array(capacity);
    this.stepping = new Uint8Array(capacity);
    this.blockedTicks = new Uint16Array(capacity);
    this.repaths = new Uint8Array(capacity);
    this.carriedBy = new Int32Array(capacity).fill(-1);
    this.targetGen = new Uint16Array(capacity);
    this.resetFields = [
      this.def,
      this.kind,
      this.owner,
      this.x,
      this.y,
      this.hp,
      this.order,
      this.destX,
      this.destY,
      this.cooldown,
      this.cargo,
      this.state,
      this.timer,
      this.retries,
      this.loops,
      this.refineryGen,
      this.failedFirst,
      this.failedSecond,
      this.failedThird,
      this.stepping,
      this.blockedTicks,
      this.repaths,
      this.targetGen,
    ];
  }

  get highWater(): number {
    return this.high;
  }

  hasRoom(count = 1): boolean {
    return this.freeIds.length + (this.capacity - this.high) >= count;
  }

  alloc(): number {
    const id = this.freeIds.pop() ?? this.nextFreshId();
    this.aliveFlags[id] = 1;
    return id;
  }

  free(id: number): void {
    if (!this.isAlive(id)) return;
    this.aliveFlags[id] = 0;
    this.gen[id] = (this.gen[id] + 1) & 0xffff;
    for (const field of this.resetFields) field[id] = 0;
    this.targetId[id] = -1;
    this.carriedBy[id] = -1;
    this.insertFreeId(id);
  }

  isAlive(id: number): boolean {
    return id >= 0 && id < this.high && this.aliveFlags[id] === 1;
  }

  *alive(): Generator<number> {
    for (let id = 0; id < this.high; id++) {
      if (this.aliveFlags[id] === 1) yield id;
    }
  }

  private nextFreshId(): number {
    if (this.high >= this.capacity) throw new Error("EntityStore full");
    return this.high++;
  }

  private insertFreeId(id: number): void {
    let position = 0;
    while (position < this.freeIds.length && this.freeIds[position] > id) position++;
    this.freeIds.splice(position, 0, id);
  }
}

export function tileOf(world: { readonly store: EntityStore }, id: number): Point {
  return { x: toInt(world.store.x[id]), y: toInt(world.store.y[id]) };
}
