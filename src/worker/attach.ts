import { SimHost, type HostPort, type SimFactory } from "./host";
import { FixedStepLoop } from "./stepLoop";

export const WAKE_INTERVAL_MS = 25;

export type Schedule = (callback: () => void, intervalMs: number) => () => void;

export const intervalSchedule: Schedule = (callback, intervalMs) => {
  const timer = setInterval(callback, intervalMs);
  return () => {
    clearInterval(timer);
  };
};

export interface WorkerScope extends HostPort {
  onmessage: ((event: { readonly data: unknown }) => void) | null;
}

export interface HostDeps {
  readonly now: () => number;
  readonly schedule: Schedule;
  readonly createSim: SimFactory;
}

export function attachSimHost(scope: WorkerScope, deps: HostDeps): () => void {
  const host = new SimHost(scope, deps.createSim);
  const loop = new FixedStepLoop(deps.now, () => {
    host.tick();
  });
  host.bindLoop(loop);
  scope.onmessage = (event) => {
    host.handle(event.data);
  };
  const cancel = deps.schedule(() => loop.wake(), WAKE_INTERVAL_MS);
  return () => {
    cancel();
    scope.onmessage = null;
    host.dispose();
  };
}
