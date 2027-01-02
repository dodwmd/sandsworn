import { advanceQueues } from "./orderQueueAdvance";
import { createQueueHandler, type OrderQueueOptions } from "./orderQueueCommand";
import type { Sim } from "./tick";

export type { OrderQueueOptions };

export function installOrderQueue(sim: Sim, options: OrderQueueOptions): void {
  sim.handlers.push(createQueueHandler(options));
  sim.systems.push((world) => {
    advanceQueues(world, options.ground);
  });
}
