import { compileFunction, createContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { Cdp } from "../smoke/cdp.ts";
import {
  READ_REPORT,
  WORKER_WRAPPER,
  wrapWorker,
  installWorkerProbe,
  navigateWithProbe,
  readWorkerReport,
  workerProblems,
  type WorkerReport,
} from "../smoke/workerProbe.ts";

const EVERY_MS = 50;

function steady(count: number, gapMs = EVERY_MS, endAt = 10000): WorkerReport {
  const snapshots = Array.from({ length: count }, (_, index) => ({
    at: endAt - (count - 1 - index) * gapMs,
    tick: index + 1,
    entities: 12,
  }));
  return { workers: 1, snapshots, now: endAt };
}

describe("worker snapshot verdict", () => {
  it("passes a 20 Hz stream", () => {
    expect(workerProblems(steady(300))).toEqual([]);
  });

  it("passes a catch-up burst that a stalled main thread delivers inside the window", () => {
    const { snapshots } = steady(120, EVERY_MS, 9000);
    const burst = Array.from({ length: 24 }, (_, index) => ({
      at: 9000 + index * 40,
      tick: 121 + index,
      entities: 12,
    }));
    expect(workerProblems({ workers: 1, snapshots: [...snapshots, ...burst], now: 10000 })).toEqual(
      [],
    );
  });

  it("fails when the probe was never installed", () => {
    expect(workerProblems(undefined)).toEqual(["worker probe was not installed"]);
  });

  it("fails when the page never created a worker", () => {
    expect(workerProblems({ workers: 0, snapshots: [], now: 10000 })).toEqual([
      "the page never created a worker",
    ]);
  });

  it("fails when the latest snapshot carries no entities", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 99 ? { ...s, entities: 0 } : s));
    expect(workerProblems({ ...report, snapshots })).toEqual([
      "worker snapshots: the latest snapshot carried no entities to render",
    ]);
  });

  it("passes when the latest snapshot carries exactly one entity", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 99 ? { ...s, entities: 1 } : s));
    expect(workerProblems({ ...report, snapshots })).toEqual([]);
  });

  it("passes when only earlier snapshots were empty", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 0 ? { ...s, entities: 0 } : s));
    expect(workerProblems({ ...report, snapshots })).toEqual([]);
  });

  it("judges a recording shorter than the window over its own length", () => {
    expect(workerProblems(steady(70))).toEqual([]);
    expect(workerProblems(steady(40, 100))[0]).toMatch(
      /39 arrived in the last 3900 ms, expected 58 to 98/,
    );
  });

  it("fails when a worker started and no snapshot arrived", () => {
    expect(workerProblems({ workers: 1, snapshots: [], now: 10000 })).toEqual([
      "worker snapshots: 0 arrived in the last 6000 ms, expected 90 to 150 (about 20 Hz)",
    ]);
  });

  it("fails a stream that is too slow", () => {
    expect(workerProblems(steady(300, 100))[0]).toMatch(/60 arrived .* expected 90 to 150/);
  });

  it("fails a stream that is too fast", () => {
    expect(workerProblems(steady(600, 25))[0]).toMatch(/240 arrived .* expected 90 to 150/);
  });

  it("accepts the lower and upper edge of the window", () => {
    expect(workerProblems(steady(300, 67))).toEqual([]);
    expect(workerProblems(steady(300, 66))).toEqual([]);
    expect(workerProblems(steady(300, 40))).toEqual([]);
  });

  it("rejects one snapshot beyond each edge", () => {
    expect(workerProblems(steady(300, 69))[0]).toMatch(/87 arrived/);
    expect(workerProblems(steady(300, 39))[0]).toMatch(/154 arrived/);
  });

  it("ignores snapshots older than the window", () => {
    const report = steady(300);
    const old = { at: 100, tick: 0, entities: 12 };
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

  it("fails ticks that go backwards only at the end of the stream", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 99 ? { ...s, tick: 5 } : s));
    expect(workerProblems({ ...report, snapshots })).toEqual([
      "worker snapshots: tick did not advance (tick 5 after tick 99)",
    ]);
  });

  it("fails a tick that repeats", () => {
    const report = steady(100);
    const snapshots = report.snapshots.map((s, i) => (i === 91 ? { ...s, tick: 91 } : s));
    expect(workerProblems({ ...report, snapshots })[0]).toMatch(/tick 91 after tick 91/);
  });
});

class FakeWorker extends EventTarget {
  sent: unknown[] = [];
  constructor(
    readonly url?: string,
    readonly options?: { type: string },
  ) {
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
  it("records tick, arrival time and entity count of snapshot messages only", () => {
    let time = 0;
    const { Worker, window } = wrapped(() => (time += 10));
    const worker = new Worker();
    deliver(worker, { type: "snapshot", tick: 7, entities: { id: [1, 2, 3] } });
    deliver(worker, { type: "error", message: "x" });
    deliver(worker, null);
    deliver(worker, { type: "snapshot", tick: 8, entities: { id: [] } });
    expect(window.__workerProbe).toEqual({
      workers: 1,
      snapshots: [
        { at: 10, tick: 7, entities: 3 },
        { at: 20, tick: 8, entities: 0 },
      ],
    });
  });

  it("counts each worker and keeps the original behaviour", () => {
    const { Worker, window } = wrapped(() => 0);
    const first = new Worker("sim.js", { type: "module" });
    const second = new Worker();
    first.postMessage("hi");
    expect(first.sent).toEqual(["hi"]);
    expect(first.url).toBe("sim.js");
    expect(first.options).toEqual({ type: "module" });
    expect((window.__workerProbe as { workers: number }).workers).toBe(2);
    expect(first).toBeInstanceOf(FakeWorker);
    expect(second).toBeInstanceOf(FakeWorker);
  });
});

function runPageScript(source: string, window: Record<string, unknown>, clock: unknown): unknown {
  const run = compileFunction(`return ${source}`, ["window", "performance"], {
    parsingContext: createContext({}),
  }) as (window: unknown, performance: unknown) => unknown;
  return run(window, clock);
}

describe("injected page scripts", () => {
  it("run on their own in a page with only window and performance", () => {
    const window: Record<string, unknown> = { Worker: FakeWorker };
    runPageScript(WORKER_WRAPPER, window, { now: () => 1234.5 });
    const Wrapped = window.Worker as typeof FakeWorker;
    const worker = new Wrapped();
    worker.dispatchEvent(
      new MessageEvent("message", { data: { type: "snapshot", tick: 3, entities: { id: [9] } } }),
    );
    expect(window.__workerProbe).toEqual({
      workers: 1,
      snapshots: [{ at: 1234.5, tick: 3, entities: 1 }],
    });
  });

  it("read the recording stamped with the page clock", () => {
    const recording = { workers: 1, snapshots: [{ at: 1, tick: 2, entities: 4 }] };
    const report = runPageScript(READ_REPORT, { __workerProbe: recording }, { now: () => 777.25 });
    expect(report).toEqual({ ...recording, now: 777.25 });
  });

  it("read a page without the probe as undefined", () => {
    expect(runPageScript(READ_REPORT, {}, { now: () => 777.25 })).toBeUndefined();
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
    const recorded = { workers: 1, snapshots: [{ at: 1, tick: 2, entities: 4 }], now: 5 };
    const report = await readWorkerReport(fakePage(recorded, calls));
    expect(report).toEqual(recorded);
    expect(calls[0][0]).toBe("Runtime.evaluate");
    const sent = calls[0][1] as { expression: string; returnByValue: boolean };
    expect(sent.returnByValue).toBe(true);
    expect(sent.expression).toBe(READ_REPORT);
  });

  it("reads a page without the wrapper as no report", async () => {
    expect(await readWorkerReport(fakePage(undefined, []))).toBeUndefined();
  });

  it("installs the wrapper before navigating", async () => {
    const calls: Call[] = [];
    await navigateWithProbe(fakePage(undefined, calls), "http://localhost/");
    expect(calls.map(([method]) => method)).toEqual([
      "Page.addScriptToEvaluateOnNewDocument",
      "Page.navigate",
    ]);
    expect(calls[1][1]).toEqual({ url: "http://localhost/" });
  });
});
