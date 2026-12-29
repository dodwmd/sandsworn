import type { Command, RejectReason } from "./commands";
import { dockChoice, touchesFootprint, type DockContext } from "./economyDock";
import { tileOf } from "./entityTile";
import { REACH, nearestRefinery, refineryAt, type RefineryTarget } from "./economySearch";
import { harvesterSpecAt, type EconomyTables, type HarvesterSpec } from "./economyTables";
import type { GroundView } from "./fliers";
import { footprintAt } from "./footprints";
import { glintChoice } from "./harvestChoice";
import { HarvestGiveUp } from "./harvestGiveUp";
import { ReachView } from "./reachView";
import { HarvestState } from "./harvestState";
import { Order } from "./orderState";
import { issueMove, issueStop } from "./orders";
import type { Point } from "./pathfinding";
import { returnCargo } from "./returnCargo";
import type { CommandHandler, Sim } from "./tick";
import { MAX_SUPPLIES, type World } from "./world";

function isWithin(a: Point, b: Point, reach: number): boolean {
  return Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach;
}

class Economy {
  private readonly dockContext: DockContext;
  private readonly giveUp: HarvestGiveUp;

  constructor(
    private readonly world: World,
    private readonly tables: EconomyTables,
    private readonly ground: GroundView,
  ) {
    const { footprints } = ground;
    this.dockContext = { world, tables, footprints, view: new ReachView(world, ground) };
    this.giveUp = new HarvestGiveUp(world.store);
  }

  update(id: number): void {
    const { store } = this.world;
    if (store.state[id] === HarvestState.Idle) return;
    if (store.carriedBy[id] >= 0) {
      this.markLifted(id);
      return;
    }
    const spec = harvesterSpecAt(this.tables, store.def[id]);
    if (spec) this.run(id, spec);
  }

  begin(id: number, spec: HarvesterSpec, from: Point): void {
    if (this.world.store.state[id] === HarvestState.Unloading) return;
    if (this.world.store.cargo[id] >= spec.capacity) this.headHome(id);
    else this.seekGlint(id, from);
  }

  returnNow(id: number): void {
    if (this.world.store.state[id] !== HarvestState.Unloading) this.headHome(id);
  }

  private markLifted(id: number): void {
    const { state } = this.world.store;
    if (state[id] === HarvestState.ToGlint) state[id] = HarvestState.LiftedToGlint;
    else if (state[id] === HarvestState.ToRefinery) state[id] = HarvestState.LiftedToRefinery;
  }

  private resumeAfterLift(id: number): void {
    const target = this.cellOf(id);
    const refinery = this.linkedRefinery(id);
    if (this.world.store.state[id] === HarvestState.LiftedToGlint) {
      this.goTo(id, target, HarvestState.ToGlint);
    } else if (refinery) this.goToDock(id, target, refinery);
    else this.headHome(id);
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
      case HarvestState.Waiting:
        this.waitForFreeDock(id);
        break;
      case HarvestState.WaitingForCell:
        this.waitForFreeCell(id);
        break;
      case HarvestState.LiftedToGlint:
      case HarvestState.LiftedToRefinery:
        this.resumeAfterLift(id);
        break;
      default:
        break;
    }
  }

  private seekGlint(id: number, from: Point): void {
    this.giveUp.startLeg(id);
    this.chooseGlint(id, from, false);
  }

  private startGlintLeg(id: number, cell: Point): void {
    this.giveUp.startLeg(id);
    this.goTo(id, cell, HarvestState.ToGlint);
  }

  private chooseGlint(id: number, from: Point, throttled: boolean): void {
    const failed = this.giveUp.failedTargets(id);
    const choice = glintChoice(this.dockContext, id, from, failed);
    if (choice.kind === "go" && !throttled) this.goTo(id, choice.target, HarvestState.ToGlint);
    else if (this.world.store.cargo[id] > 0) this.headHome(id);
    else if (choice.kind === "giveUp") this.idle(id);
    else this.waitForCell(id);
  }

  private headHome(id: number): void {
    this.giveUp.startLeg(id);
    this.chooseDock(id, false);
  }

  private chooseDock(id: number, throttled: boolean): void {
    const refinery = nearestRefinery(this.world, this.tables, id);
    if (!refinery) {
      this.idle(id);
      return;
    }
    const failed = this.giveUp.failedTargets(id);
    const choice = dockChoice(this.dockContext, id, refinery.id, failed);
    if (choice.kind === "go" && !throttled) this.goToDock(id, choice.target, refinery);
    else if (choice.kind === "giveUp") this.idle(id);
    else this.waitForDock(id);
  }

  private goToDock(id: number, tile: Point, refinery: RefineryTarget): void {
    this.goTo(id, tile, HarvestState.ToRefinery);
    this.link(id, refinery.id);
  }

  private waitForDock(id: number): void {
    this.stopAndWait(id, HarvestState.Waiting);
  }

  private waitForCell(id: number): void {
    this.stopAndWait(id, HarvestState.WaitingForCell);
  }

  private stopAndWait(id: number, state: number): void {
    issueStop(this.world, id);
    this.world.store.state[id] = state;
    this.giveUp.beginWait(id);
  }

  private waitForFreeDock(id: number): void {
    if (!this.giveUp.pollDue(id)) return;
    if (this.giveUp.failedTargets(id).length > 0 && this.noDockLeft(id)) this.giveUp.startLeg(id);
    this.chooseDock(id, false);
  }

  private waitForFreeCell(id: number): void {
    if (!this.giveUp.pollDue(id)) return;
    const from = this.searchOrigin(id);
    if (this.giveUp.failedTargets(id).length > 0 && this.noGlintLeft(id, from))
      this.giveUp.startLeg(id);
    this.chooseGlint(id, from, false);
  }

  private noDockLeft(id: number): boolean {
    const refinery = nearestRefinery(this.world, this.tables, id);
    if (!refinery) return false;
    const failed = this.giveUp.failedTargets(id);
    return dockChoice(this.dockContext, id, refinery.id, failed).kind === "wait";
  }

  private noGlintLeft(id: number, from: Point): boolean {
    return glintChoice(this.dockContext, id, from, this.giveUp.failedTargets(id)).kind === "wait";
  }

  private onFailedRoute(id: number): void {
    const cell = this.cellOf(id);
    const hasBudget = this.giveUp.recordFailure(id, this.world.grid.idx(cell.x, cell.y));
    if (this.world.store.state[id] === HarvestState.ToRefinery) this.chooseDock(id, !hasBudget);
    else this.chooseGlint(id, this.searchOrigin(id), !hasBudget);
  }

  private goTo(id: number, tile: Point, state: number): void {
    issueMove(this.world, id, tile.x, tile.y);
    this.world.store.state[id] = state;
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

  private link(id: number, refinery: number): void {
    this.world.store.targetId[id] = refinery;
    this.world.store.refineryGen[id] = this.world.store.gen[refinery];
  }

  private linkedRefinery(id: number): RefineryTarget | null {
    const { store } = this.world;
    const refinery = store.targetId[id];
    const target = refineryAt(this.world, this.tables, refinery);
    return target && store.gen[refinery] === store.refineryGen[id] ? target : null;
  }

  private searchOrigin(id: number): Point {
    return tileOf(this.world, id);
  }

  private cellOf(id: number): Point {
    return { x: this.world.store.destX[id], y: this.world.store.destY[id] };
  }

  private travelToGlint(id: number): void {
    const { store, grid } = this.world;
    const cell = this.cellOf(id);
    if (grid.glint(cell.x, cell.y) <= 0) this.seekGlint(id, this.searchOrigin(id));
    else if (isWithin(tileOf(this.world, id), cell, REACH)) this.startMining(id);
    else if (store.order[id] === Order.Idle) this.onFailedRoute(id);
  }

  private mine(id: number, spec: HarvesterSpec): void {
    const { store, grid } = this.world;
    const cell = this.cellOf(id);
    if (store.cargo[id] >= spec.capacity) this.headHome(id);
    else if (grid.glint(cell.x, cell.y) <= 0) this.seekGlint(id, cell);
    else if (!isWithin(tileOf(this.world, id), cell, REACH)) this.startGlintLeg(id, cell);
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
    else if (this.world.store.order[id] === Order.Idle) this.onFailedRoute(id);
  }

  private isDocked(id: number, { id: refinery }: RefineryTarget): boolean {
    const size = footprintAt(this.ground.footprints, this.world.store.def[refinery]);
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
    if (store.cargo[id] === 0) this.seekGlint(id, this.searchOrigin(id));
  }
}

export interface HarvestStart {
  readonly id: number;
  readonly origin: Point;
}

export function beginHarvests(
  world: World,
  tables: EconomyTables,
  ground: GroundView,
  starts: readonly HarvestStart[],
): void {
  const economy = new Economy(world, tables, ground);
  for (const { id, origin } of starts) {
    const spec = harvesterSpecAt(tables, world.store.def[id]);
    if (spec) economy.begin(id, spec, origin);
  }
}

function startHarvest(
  world: World,
  tables: EconomyTables,
  ground: GroundView,
  command: Extract<Command, { type: "harvest" }>,
): RejectReason | null {
  const specs = command.unitIds.map((id) => harvesterSpecAt(tables, world.store.def[id]));
  if (specs.includes(null)) return "unknownUnit";
  const origin = { x: command.x, y: command.y };
  beginHarvests(
    world,
    tables,
    ground,
    command.unitIds.map((id) => ({ id, origin })),
  );
  return null;
}

function cancelHarvest(world: World, unitIds: readonly number[]): void {
  for (const id of unitIds) world.store.state[id] = HarvestState.Idle;
}

export function installEconomy(sim: Sim, tables: EconomyTables, ground: GroundView): void {
  sim.systems.push((world) => {
    const economy = new Economy(world, tables, ground);
    for (const id of world.store.alive()) economy.update(id);
  });
  const handler: CommandHandler = (world, _player, command) => {
    if (command.type === "harvest") return startHarvest(world, tables, ground, command);
    if (command.type === "returnCargo") {
      return returnCargo(world, tables, command, new Economy(world, tables, ground));
    }
    if ("unitIds" in command) cancelHarvest(world, command.unitIds);
    return null;
  };
  sim.handlers.push(handler);
}
