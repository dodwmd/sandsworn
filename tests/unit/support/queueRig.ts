import { flierLookup } from "../../../src/sim/fliers";
import { footprintTable } from "../../../src/sim/footprints";
import { installOrderQueue } from "../../../src/sim/orderQueueSystem";
import type { Command } from "../../../src/sim/commands";
import type { SimEvent } from "../../../src/sim/world";
import { combatRig, data, defs, type CombatRig } from "./combatFixture";

export const QUEUE_LIMIT = 3;

export interface QueueRig extends CombatRig {
  submit(command: Command): SimEvent[];
  queuedLegs(id: number): number;
}

export function queueRig(): QueueRig {
  const rig = combatRig();
  installOrderQueue(rig.sim, {
    defs,
    limit: QUEUE_LIMIT,
    ground: { footprints: footprintTable(data, defs), isFlier: flierLookup(defs) },
  });
  return {
    ...rig,
    submit: (command) => {
      rig.sim.submit(command, 0);
      return rig.run(1);
    },
    queuedLegs: (id) => rig.sim.world.orderQueue.lengthOf(id),
  };
}
