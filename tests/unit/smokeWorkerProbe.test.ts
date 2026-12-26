import { describe, expect, it } from "vitest";
import type { Cdp } from "../smoke/cdp.ts";
import {
  WORKER_WRAPPER,
  wrapWorker,
  installWorkerProbe,
  readWorkerReport,
  workerProblems,
  type WorkerReport,
} from "../smoke/workerProbe.ts";

const EVERY_MS = 50;

function steady(count: number, gapMs = EVERY_MS, endAt = 10000): WorkerReport {
  const snapshots = Array.from({ length: count }, (_, index) => ({
    at: endAt - (count - 1 - index) * gapMs,
    tick: index + 1,
  }));
  return { workers: 1, snapshots, now: endAt };
}

describe("worker snapshot verdict", () => {
  it("passes a 20 Hz stream", () => {
    expect(workerProblems(steady(100))).toEqual([]);
  });

  it("passes when no worker was started", () => {
    expect(workerProblems({ workers: 0, snapshots: [], now: 10000 })).toEqual([]);
  });

  it("fails when a worker started and no snapshot arrived", () => {
    expect(workerProblems({ workers: 1, snapshots: [], now: 10000 })).toEqual([
      "worker snapshots: 0 arrived in the last 2000 ms, expected 30 to 50 (about 20 Hz)",
    ]);
  });

  it("fails a stream that is too slow", () => {
    expect(workerProblems(steady(100, 100))[0]).toMatch(/20 arrived .* expected 30 to 50/);
  });

  it("fails a stream that is too fast", () => {
    expect(workerProblems(steady(200, 25))[0]).toMatch(/80 arrived .* expected 30 to 50/);
  });

  it("accepts the lower and upper edge of the window", () => {
    expect(workerProblems(steady(100, 67))).toEqual([]);
    expect(workerProblems(steady(100, 66))).toEqual([]);
    expect(workerProblems(steady(100, 40))).toEqual([]);
  });

  it("rejects one snapshot beyond each edge", () => {
    expect(workerProblems(steady(100, 69))[0]).toMatch(/29 arrived/);
    expect(workerProblems(steady(100, 39))[0]).toMatch(/52 arrived/);
  });

  it("ignores snapshots older than the window", () => {
    const report = steady(100);
    const old = { at: 100, tick: 0 };
    expect(workerProblems({ ...report, snapshots: [old, ...report.snapshots] })).toEqual([]);
    expect(workerProblems({ ...report, snapshots: [old, old, old] })[0]).toMatch(
      /^worker snapshots: 0 arrived/,
    );
  });

  it("fails ticks that go backwards", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 90 ? { ...s, tick: 1 } : s));
    expect(workerProblems({ ...report, snapshots })).toEqual([
      "worker snapshots: tick did not advance (tick 1 after tick 90)",
    ]);
  });

  it("fails ticks that go backwards at the start of the stream", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 1 ? { ...s, tick: 0 } : s));
    expect(workerProblems({ ...report, snapshots })[0]).toMatch(/tick 0 after tick 1/);
  });

  it("fails a tick that repeats", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 91 ? { ...s, tick: 91 } : s));
    expect(workerProblems({ ...report, snapshots })[0]).toMatch(/tick 91 after tick 91/);
  });
});

class FakeWorker extends EventTarget {
  sent: unknown[] = [];
  constructor(readonly url?: string) {
    super();
  }
  postMessage(message: unknown): void {
    this.sent.push(message);
  }
}

function wrapped(clock: () => number): {
  Worker: typeof FakeWorker;
  window: Record<string, unknown>;
} {
  const window: Record<string, unknown> = { Worker: FakeWorker };
  wrapWorker(window as never, { now: clock });
  return { Worker: window.Worker as typeof FakeWorker, window };
}

function deliver(worker: FakeWorker, data: unknown): void {
  worker.dispatchEvent(new MessageEvent("message", { data }));
}

describe("worker wrapper script", () => {
  it("records tick and arrival time of snapshot messages only", () => {
    let time = 0;
    const { Worker, window } = wrapped(() => (time += 10));
    const worker = new Worker();
    deliver(worker, { type: "snapshot", tick: 7 });
    deliver(worker, { type: "error", message: "x" });
    deliver(worker, null);
    deliver(worker, { type: "snapshot", tick: 8 });
    expect(window.__workerProbe).toEqual({
      workers: 1,
      snapshots: [
        { at: 10, tick: 7 },
        { at: 20, tick: 8 },
      ],
    });
  });

  it("counts each worker and keeps the original behaviour", () => {
    const { Worker, window } = wrapped(() => 0);
    const first = new Worker("sim.js");
    const second = new Worker();
    first.postMessage("hi");
    expect(first.sent).toEqual(["hi"]);
    expect(first.url).toBe("sim.js");
    expect((window.__workerProbe as { workers: number }).workers).toBe(2);
    expect(first).toBeInstanceOf(FakeWorker);
    expect(second).toBeInstanceOf(FakeWorker);
  });
});

type Call = [string, Record<string, unknown> | undefined];

function fakePage(value: unknown, calls: Call[]): Cdp {
  return {
    send: (method, params) => {
      calls.push([method, params]);
      return Promise.resolve({ result: { value } });
    },
    onEvent: () => undefined,
    close: () => undefined,
  };
}

describe("worker probe over cdp", () => {
  it("installs the wrapper before page scripts run", async () => {
    const calls: Call[] = [];
    await installWorkerProbe(fakePage(undefined, calls));
    expect(calls).toEqual([["Page.addScriptToEvaluateOnNewDocument", { source: WORKER_WRAPPER }]]);
  });

  it("reads the recorded report with the page clock", async () => {
    const calls: Call[] = [];
    const recorded = { workers: 1, snapshots: [{ at: 1, tick: 2 }], now: 5 };
    const report = await readWorkerReport(fakePage(recorded, calls));
    expect(report).toEqual(recorded);
    expect(calls[0][0]).toBe("Runtime.evaluate");
    const sent = calls[0][1] as { expression: string; returnByValue: boolean };
    expect(sent.returnByValue).toBe(true);
    expect(sent.expression).toContain("__workerProbe");
    expect(sent.expression).toContain("performance.now()");
  });

  it("reads a page without the wrapper as no worker", async () => {
    const report = await readWorkerReport(fakePage(undefined, []));
    expect(report).toEqual({ workers: 0, snapshots: [], now: 0 });
  });
});
