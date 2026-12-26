import type { Command, RejectReason } from "./commands";
import { dockTileFor, touchesFootprint, type DockContext } from "./economyDock";
import {
  REACH,
  nearestGlint,
  nearestRefinery,
  refineryAt,
  tileOf,
  type RefineryTarget,
} from "./economySearch";
import { harvesterSpecAt, type EconomyTables, type HarvesterSpec } from "./economyTables";
import { footprintAt, type Footprint } from "./footprints";
import { HarvestState } from "./harvestState";
import { Order } from "./orderState";
import { issueMove, issueStop } from "./orders";
import type { Point } from "./pathfinding";
import type { CommandHandler, Sim } from "./tick";
import { MAX_SUPPLIES, type World } from "./world";

const MAX_RETRIES = 3;
const RETRY_SHIFT = 16;
const GEN_MASK = 0xffff;

function isWithin(a: Point, b: Point, reach: number): boolean {
  return Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach;
}

function isSameTile(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

class Economy {
  private readonly dockContext: DockContext;

  constructor(
    private readonly world: World,
    private readonly tables: EconomyTables,
    private readonly footprints: readonly Footprint[],
  ) {
    this.dockContext = { world, tables, footprints };
  }

  update(id: number): void {
    const { store } = this.world;
    if (store.state[id] === HarvestState.Idle) return;
    const spec = harvesterSpecAt(this.tables, store.def[id]);
    if (spec) this.run(id, spec);
  }

  begin(id: number, spec: HarvesterSpec, from: Point): void {
    if (this.world.store.cargo[id] >= spec.capacity) this.headHome(id);
    else this.seekGlint(id, from);
  }

  private run(id: number, spec: HarvesterSpec): void {
    switch (this.world.store.state[id]) {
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

  private seekGlint(id: number, from: Point): void {
    const cell = nearestGlint(this.world.grid, from);
    if (cell) this.goTo(id, cell, HarvestState.ToGlint);
    else if (this.world.store.cargo[id] > 0) this.headHome(id);
    else this.idle(id);
  }

  private headHome(id: number, retries = 0): void {
    const refinery = nearestRefinery(this.world, this.tables, id);
    const dock = refinery ? dockTileFor(this.dockContext, id, refinery.id) : null;
    if (!refinery || !dock || (retries > 0 && isSameTile(dock, this.cellOf(id)))) {
      this.idle(id);
      return;
    }
    this.goTo(id, dock, HarvestState.ToRefinery, retries);
    this.link(id, refinery.id, retries);
  }

  private giveUp(id: number): void {
    const retries = this.retriesOf(id) + 1;
    if (retries > MAX_RETRIES) this.idle(id);
    else if (this.world.store.state[id] === HarvestState.ToRefinery) this.headHome(id, retries);
    else this.retargetGlint(id, retries);
  }

  private retargetGlint(id: number, retries: number): void {
    const cell = nearestGlint(this.world.grid, tileOf(this.world, id), this.cellOf(id));
    if (cell) this.goTo(id, cell, HarvestState.ToGlint, retries);
    else if (this.world.store.cargo[id] > 0) this.headHome(id, retries);
    else this.idle(id);
  }

  private retriesOf(id: number): number {
    return this.world.store.timer[id] >> RETRY_SHIFT;
  }

  private goTo(id: number, tile: Point, state: number, retries = 0): void {
    issueMove(this.world, id, tile.x, tile.y);
    this.world.store.state[id] = state;
    this.world.store.timer[id] = retries << RETRY_SHIFT;
  }

  private idle(id: number): void {
    issueStop(this.world, id);
    this.world.store.state[id] = HarvestState.Idle;
  }

  private startMining(id: number): void {
    issueStop(this.world, id);
    this.world.store.state[id] = HarvestState.Mining;
  }

  private dock(id: number, refinery: RefineryTarget): void {
    issueStop(this.world, id);
    this.link(id, refinery.id);
    this.world.store.state[id] = HarvestState.Unloading;
  }

  private link(id: number, refinery: number, retries = 0): void {
    this.world.store.targetId[id] = refinery;
    this.world.store.timer[id] = this.world.store.gen[refinery] | (retries << RETRY_SHIFT);
  }

  private linkedRefinery(id: number): RefineryTarget | null {
    const { store } = this.world;
    const refinery = store.targetId[id];
    const target = refineryAt(this.world, this.tables, refinery);
    return target && store.gen[refinery] === (store.timer[id] & GEN_MASK) ? target : null;
  }

  private cellOf(id: number): Point {
    return { x: this.world.store.destX[id], y: this.world.store.destY[id] };
  }

  private travelToGlint(id: number): void {
    const { store, grid } = this.world;
    const cell = this.cellOf(id);
    if (grid.glint(cell.x, cell.y) <= 0) this.seekGlint(id, tileOf(this.world, id));
    else if (isWithin(tileOf(this.world, id), cell, REACH)) this.startMining(id);
    else if (store.order[id] === Order.Idle) this.giveUp(id);
  }

  private mine(id: number, spec: HarvesterSpec): void {
    const { store, grid } = this.world;
    const cell = this.cellOf(id);
    if (store.cargo[id] >= spec.capacity) this.headHome(id);
    else if (grid.glint(cell.x, cell.y) <= 0) this.seekGlint(id, cell);
    else if (!isWithin(tileOf(this.world, id), cell, REACH))
      this.goTo(id, cell, HarvestState.ToGlint);
    else this.load(id, spec, cell);
  }

  private load(id: number, spec: HarvesterSpec, cell: Point): void {
    const { store, grid } = this.world;
    const wanted = Math.min(spec.rate, spec.capacity - store.cargo[id]);
    store.cargo[id] += grid.mine(cell.x, cell.y, wanted);
    if (store.cargo[id] >= spec.capacity) this.headHome(id);
  }

  private travelToRefinery(id: number): void {
    const refinery = this.linkedRefinery(id);
    if (!refinery) this.headHome(id);
    else if (this.isDocked(id, refinery)) this.dock(id, refinery);
    else if (this.world.store.order[id] === Order.Idle) this.giveUp(id);
  }

  private isDocked(id: number, { id: refinery }: RefineryTarget): boolean {
    const size = footprintAt(this.footprints, this.world.store.def[refinery]);
    return touchesFootprint(tileOf(this.world, id), tileOf(this.world, refinery), size);
  }

  private unload(id: number): void {
    const { store, players } = this.world;
    const refinery = this.linkedRefinery(id);
    if (!refinery || !this.isDocked(id, refinery)) {
      this.headHome(id);
      return;
    }
    const player = players.find((candidate) => candidate.id === store.owner[id]);
    if (!player) {
      this.idle(id);
      return;
    }
    const unloaded = Math.min(refinery.spec.unloadRate, store.cargo[id]);
    store.cargo[id] -= unloaded;
    player.supplies = Math.min(
      MAX_SUPPLIES,
      player.supplies + unloaded * refinery.spec.creditsPerUnit,
    );
    if (store.cargo[id] === 0) this.seekGlint(id, tileOf(this.world, id));
  }
}

function startHarvest(
  world: World,
  tables: EconomyTables,
  footprints: readonly Footprint[],
  command: Extract<Command, { type: "harvest" }>,
): RejectReason | null {
  const specs = command.unitIds.map((id) => harvesterSpecAt(tables, world.store.def[id]));
  if (specs.includes(null)) return "unknownUnit";
  const economy = new Economy(world, tables, footprints);
  command.unitIds.forEach((id, index) => {
    const spec = specs[index];
    if (spec) economy.begin(id, spec, command);
  });
  return null;
}

function cancelHarvest(world: World, unitIds: readonly number[]): void {
  for (const id of unitIds) world.store.state[id] = HarvestState.Idle;
}

export function installEconomy(
  sim: Sim,
  tables: EconomyTables,
  footprints: readonly Footprint[],
): void {
  sim.systems.push((world) => {
    const economy = new Economy(world, tables, footprints);
    for (const id of world.store.alive()) economy.update(id);
  });
  const handler: CommandHandler = (world, _player, command) => {
    if (command.type === "harvest") return startHarvest(world, tables, footprints, command);
    if ("unitIds" in command) cancelHarvest(world, command.unitIds);
    return null;
  };
  sim.handlers.push(handler);
}
