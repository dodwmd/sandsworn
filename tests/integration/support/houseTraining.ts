import { HarvestState } from "../../../src/sim/harvestState";
import { NOT_CARRIED } from "../../../src/sim/liftCargo";
import { Order } from "../../../src/sim/orderState";
import { HUMAN, type HouseView } from "./houseView";

function producible(view: HouseView, producer: number, options: readonly string[]): string[] {
  const name = view.structureName(producer);
  return options.filter((unit) => view.defs.unit(unit)?.def.producedBy.includes(name));
}

function wantedUnit(
  view: HouseView,
  producer: number,
  trained: Map<string, number>,
): string | undefined {
  const harvester = producible(view, producer, ["harvester"])[0];
  const short = view.unitsNamed("harvester").length < view.script.harvesters;
  if (harvester && short && !view.unitQueued(harvester)) return harvester;
  const options = producible(view, producer, view.script.army);
  const count = (id: string): number => trained.get(id) ?? 0;
  return options.reduce<string | undefined>(
    (least, id) => (least === undefined || count(id) < count(least) ? id : least),
    undefined,
  );
}

function ensureRally(view: HouseView, producer: number): void {
  if (view.hasRally(producer)) return;
  view.sim.submit({ type: "setRally", producerId: producer, ...view.script.rally }, HUMAN);
}

export function trainAt(view: HouseView, producer: number, trained: Map<string, number>): void {
  const unitId = wantedUnit(view, producer, trained);
  if (unitId === undefined) return;
  ensureRally(view, producer);
  if (view.producing(producer)) return;
  const cost = view.defs.unit(unitId)?.def.cost ?? Infinity;
  if (!view.affordable(cost)) return;
  view.commit(cost);
  view.sim.submit({ type: "queueUnit", player: HUMAN, producerId: producer, unitId }, HUMAN);
  trained.set(unitId, (trained.get(unitId) ?? 0) + 1);
}

export function sendIdleHarvesters(view: HouseView): void {
  const { store } = view.sim.world;
  const idle = view
    .unitsNamed("harvester")
    .filter(
      (id) =>
        store.order[id] === Order.Idle &&
        store.state[id] === HarvestState.Idle &&
        store.carriedBy[id] === NOT_CARRIED,
    );
  if (idle.length === 0) return;
  view.sim.submit({ type: "harvest", unitIds: idle, ...view.richestField() }, HUMAN);
}
