import { attachSimHost, intervalSchedule, type WorkerScope } from "./attach";
import { createSimFromInit } from "./simFactory";

attachSimHost(self as unknown as WorkerScope, {
  now: () => performance.now(),
  schedule: intervalSchedule,
  createSim: createSimFromInit,
});
