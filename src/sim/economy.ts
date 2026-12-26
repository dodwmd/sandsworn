import type { Command } from "./commands";
import { MAX_SUPPLIES, type EconomyDefs, type HarvesterSpec } from "./economyDefs";
import { isRefineryOf, nearestGlint, nearestRefinery, tileOf } from "./economySearch";
import { HarvestState } from "./harvestState";
import type { Point } from "./pathfinding";
import type { World } from "./world";

const ORDER_IDLE = 0;
const ORDER_MOVE = 1;
const REACH = 1;

export function applyHarvest(world: World, command: Command): void {
  if (command.type !== "harvest") return;
  const { store } = world;
  for (const id of command.unitIds) {
    store.state[id] = HarvestState.Requested;
    store.destX[id] = command.x;
    store.destY[id] = command.y;
  }
}

class Economy {
  constructor(
    private readonly world: World,
    private readonly defs: EconomyDefs,
  ) {}

  update(id: number): void {
    const { store } = this.world;
    const spec = this.defs.harvesters.get(store.def[id]);
    if (!spec) {
      if (store.state[id] === HarvestState.Requested) store.state[id] = HarvestState.Idle;
      return;
    }
    this.run(id, spec);
  }

  private run(id: number, spec: HarvesterSpec): void {
    switch (this.world.store.state[id]) {
      case HarvestState.Requested:
        this.begin(id, spec);
        break;
      case HarvestState.ToGlint:
        this.travelToGlint(id);
        break;
      case HarvestState.Mining:
        this.mine(id, spec);
        break;
      case HarvestState.ToRefinery:
        this.travelToRefinery(id);
        break;
      case HarvestState.Unloading:
        this.unload(id);
        break;
      default:
        break;
    }
  }

  private begin(id: number, spec: HarvesterSpec): void {
    const { store } = this.world;
    if (store.cargo[id] >= spec.capacity) this.headHome(id);
    else this.seekGlint(id, { x: store.destX[id], y: store.destY[id] });
  }

  private seekGlint(id: number, from: Point): void {
    const cell = nearestGlint(this.world.grid, from);
    if (cell) this.goTo(id, cell, HarvestState.ToGlint);
    else if (this.world.store.cargo[id] > 0) this.headHome(id);
    else this.idle(id);
  }

  private headHome(id: number): void {
    const refinery = nearestRefinery(this.world, this.defs, id);
    if (refinery < 0) {
      this.idle(id);
      return;
    }
    this.world.store.targetId[id] = refinery;
    this.goTo(id, tileOf(this.world, refinery), HarvestState.ToRefinery);
  }

  private goTo(id: number, tile: Point, state: number): void {
    const { store } = this.world;
    store.destX[id] = tile.x;
    store.destY[id] = tile.y;
    store.order[id] = ORDER_MOVE;
    store.state[id] = state;
  }

  private idle(id: number): void {
    this.world.store.order[id] = ORDER_IDLE;
    this.world.store.state[id] = HarvestState.Idle;
  }

  private settle(id: number, state: number): void {
    this.world.store.order[id] = ORDER_IDLE;
    this.world.store.state[id] = state;
  }

  private travelToGlint(id: number): void {
    const { store, grid } = this.world;
    const cell = { x: store.destX[id], y: store.destY[id] };
    if (grid.glint(cell.x, cell.y) <= 0) this.seekGlint(id, tileOf(this.world, id));
    else if (isWithin(tileOf(this.world, id), cell, REACH)) this.settle(id, HarvestState.Mining);
    else if (store.order[id] === ORDER_IDLE) this.idle(id);
  }

  private mine(id: number, spec: HarvesterSpec): void {
    const { store, grid } = this.world;
    const cell = { x: store.destX[id], y: store.destY[id] };
    if (store.cargo[id] >= spec.capacity) this.headHome(id);
    else if (grid.glint(cell.x, cell.y) <= 0) this.seekGlint(id, cell);
    else this.load(id, spec, cell);
  }

  private load(id: number, spec: HarvesterSpec, cell: Point): void {
    const { store, grid } = this.world;
    const wanted = Math.min(spec.rate, spec.capacity - store.cargo[id]);
    store.cargo[id] += grid.mine(cell.x, cell.y, wanted);
    if (store.cargo[id] >= spec.capacity) this.headHome(id);
  }

  private travelToRefinery(id: number): void {
    const { store } = this.world;
    const refinery = store.targetId[id];
    if (!isRefineryOf(this.world, this.defs, refinery, store.owner[id])) this.headHome(id);
    else if (this.isDocked(id, refinery)) this.settle(id, HarvestState.Unloading);
    else if (store.order[id] === ORDER_IDLE) this.idle(id);
  }

  private isDocked(id: number, refinery: number): boolean {
    const { footprint } = this.defs.refineries.get(this.world.store.def[refinery]) ?? {
      footprint: { w: 0, h: 0 },
    };
    const origin = tileOf(this.world, refinery);
    const tile = tileOf(this.world, id);
    return (
      tile.x >= origin.x - REACH &&
      tile.y >= origin.y - REACH &&
      tile.x < origin.x + footprint.w + REACH &&
      tile.y < origin.y + footprint.h + REACH
    );
  }

  private unload(id: number): void {
    const { store, players } = this.world;
    const refinery = store.targetId[id];
    const player = players.find((candidate) => candidate.id === store.owner[id]);
    const spec = this.defs.refineries.get(store.def[refinery]);
    if (!spec || !isRefineryOf(this.world, this.defs, refinery, store.owner[id])) {
      this.headHome(id);
      return;
    }
    if (!player) {
      this.idle(id);
      return;
    }
    const unloaded = Math.min(spec.unloadRate, store.cargo[id]);
    store.cargo[id] -= unloaded;
    player.supplies = Math.min(MAX_SUPPLIES, player.supplies + unloaded * spec.creditsPerUnit);
    if (store.cargo[id] === 0) this.seekGlint(id, tileOf(this.world, id));
  }
}

function isWithin(a: Point, b: Point, reach: number): boolean {
  return Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach;
}

export function createEconomySystem(defs: EconomyDefs): (world: World) => void {
  return (world) => {
    const economy = new Economy(world, defs);
    for (const id of world.store.alive()) economy.update(id);
  };
}
