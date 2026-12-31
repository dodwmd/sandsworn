import { TICKS_PER_SECOND } from "../../src/shared/tickRate.ts";
import type { Cdp } from "./cdp.ts";

interface Arrival {
  readonly at: number;
  readonly tick: number;
  readonly entities: number;
}

export interface WorkerReport {
  readonly workers: number;
  readonly snapshots: readonly Arrival[];
  readonly now: number;
}

const WINDOW_MS = 6000;
const TOLERANCE = 0.25;

function snapshotBounds(spanMs: number): { min: number; max: number } {
  const expected = (TICKS_PER_SECOND * spanMs) / 1000;
  return {
    min: Math.floor((1 - TOLERANCE) * expected),
    max: Math.ceil((1 + TOLERANCE) * expected),
  };
}

interface Recording {
  workers: number;
  snapshots: Arrival[];
}

interface WrapScope {
  Worker: new (...args: never[]) => EventTarget;
  __workerProbe?: Recording;
  __simWorkers?: { postMessage(message: unknown): void }[];
}

export function wrapWorker(scope: WrapScope, clock: { now(): number }): void {
  const probe: Recording = { workers: 0, snapshots: [] };
  scope.__workerProbe = probe;
  const workers: { postMessage(message: unknown): void }[] = [];
  scope.__simWorkers = workers;
  const Original = scope.Worker;
  scope.Worker = class extends Original {
    constructor(...args: never[]) {
      super(...args);
      probe.workers += 1;
      workers.push(this as unknown as { postMessage(message: unknown): void });
      this.addEventListener("message", (event) => {
        const data = (
          event as MessageEvent<{
            type?: string;
            tick: number;
            entities: { id: ArrayLike<number> };
          } | null>
        ).data;
        if (data?.type === "snapshot") {
          probe.snapshots.push({
            at: clock.now(),
            tick: data.tick,
            entities: data.entities.id.length,
          });
        }
      });
    }
  };
}

function readProbe(
  scope: { __workerProbe?: Recording },
  clock: { now(): number },
): WorkerReport | undefined {
  const probe = scope.__workerProbe;
  return probe ? { ...probe, now: clock.now() } : undefined;
}

function pageScript(script: (scope: never, clock: never) => unknown): string {
  return `(${script.toString()})(window, performance)`;
}

export const WORKER_WRAPPER = pageScript(wrapWorker);

export const READ_REPORT = pageScript(readProbe);

export async function installWorkerProbe(page: Cdp): Promise<void> {
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: WORKER_WRAPPER });
}

export async function navigateWithProbe(page: Cdp, url: string): Promise<void> {
  await installWorkerProbe(page);
  await page.send("Page.navigate", { url });
}

export async function readWorkerReport(page: Cdp): Promise<WorkerReport | undefined> {
  const reply = await page.send("Runtime.evaluate", {
    expression: READ_REPORT,
    returnByValue: true,
  });
  const value = (reply.result as { value?: WorkerReport } | undefined)?.value;
  return value;
}

function rateProblem(report: WorkerReport): string | undefined {
  const recorded = report.snapshots[0] ? report.now - report.snapshots[0].at : WINDOW_MS;
  const spanMs = Math.min(WINDOW_MS, recorded);
  const arrived = report.snapshots.filter((s) => s.at > report.now - spanMs).length;
  const { min, max } = snapshotBounds(spanMs);
  if (arrived >= min && arrived <= max) return undefined;
  return `worker snapshots: ${String(arrived)} arrived in the last ${String(spanMs)} ms, expected ${String(min)} to ${String(max)} (about ${String(TICKS_PER_SECOND)} Hz)`;
}

function tickProblem(report: WorkerReport): string | undefined {
  for (let index = 1; index < report.snapshots.length; index++) {
    const before = report.snapshots[index - 1].tick;
    const after = report.snapshots[index].tick;
    if (after <= before) {
      return `worker snapshots: tick did not advance (tick ${String(after)} after tick ${String(before)})`;
    }
  }
  return undefined;
}

function entityProblem(report: WorkerReport): string | undefined {
  const latest = report.snapshots.at(-1);
  if (!latest || latest.entities > 0) return undefined;
  return "worker snapshots: the latest snapshot carried no entities to render";
}

export function workerProblems(report: WorkerReport | undefined): string[] {
  if (!report) return ["worker probe was not installed"];
  if (report.workers === 0) return ["the page never created a worker"];
  return [rateProblem(report), tickProblem(report), entityProblem(report)].filter(
    (p) => p !== undefined,
  );
}

const PAUSE_SCRIPT = `(window.__simWorkers ?? []).forEach((w) => w.postMessage({ type: "control", action: "pause" }))`;

export async function pauseSim(page: Cdp): Promise<void> {
  await page.send("Runtime.evaluate", { expression: PAUSE_SCRIPT });
}
