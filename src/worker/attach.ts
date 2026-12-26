import { SimHost, type HostPort, type SimFactory } from "./host";
import { FixedStepLoop } from "./stepLoop";

export const WAKE_INTERVAL_MS = 25;

export interface WorkerScope extends HostPort {
  onmessage: ((event: { readonly data: unknown }) => void) | null;
}

export interface HostDeps {
  readonly now: () => number;
  readonly createSim: SimFactory;
}

export function attachSimHost(scope: WorkerScope, deps: HostDeps): () => void {
  const host = new SimHost(scope, deps.createSim);
  const loop = new FixedStepLoop(deps.now, () => {
    host.tick();
  });
  scope.onmessage = (event) => {
    host.handle(event.data);
  };
  const timer = setInterval(() => loop.wake(), WAKE_INTERVAL_MS);
  return () => {
    clearInterval(timer);
    scope.onmessage = null;
    host.dispose();
  };
}
