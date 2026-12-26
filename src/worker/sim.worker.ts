import { attachSimHost, type WorkerScope } from "./attach";
import { createSimFromInit } from "./simFactory";

attachSimHost(self as unknown as WorkerScope, {
  now: () => performance.now(),
  createSim: createSimFromInit,
});
