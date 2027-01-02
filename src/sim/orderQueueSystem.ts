import { advanceQueues } from "./orderQueueAdvance";
import { createQueueGuard, createQueueHandler, type OrderQueueOptions } from "./orderQueueCommand";
import type { Sim } from "./tick";

export type { OrderQueueOptions };

export function installOrderQueue(sim: Sim, options: OrderQueueOptions): void {
  sim.setGuard("queue", createQueueGuard(options));
  sim.handlers.push(createQueueHandler(options));
  sim.systems.push((world) => {
    advanceQueues(world, options.ground);
  });
}
