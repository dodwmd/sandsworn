import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkerTransport } from "../../src/game/workerTransport";
import { SimClient } from "../../src/game/simClient";
import type { ServerMessage } from "../../src/game/protocol";

class FakeWorker {
  static readonly created: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  sent: unknown[] = [];
  constructor(
    readonly url: URL,
    readonly options: unknown,
  ) {
    FakeWorker.created.push(this);
  }
  terminated = false;
  postMessage(message: unknown): void {
    this.sent.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
}

function last(): FakeWorker | undefined {
  return FakeWorker.created.at(-1);
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.created.length = 0;
});

describe("createWorkerTransport", () => {
  it("starts the sim worker as an ES module", () => {
    vi.stubGlobal("Worker", FakeWorker);
    createWorkerTransport();
    expect(last()?.url.pathname).toMatch(/\/src\/worker\/sim\.worker\.ts$/);
    expect(last()?.options).toEqual({ type: "module" });
  });

  it("forwards client messages to the worker", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const transport = createWorkerTransport();
    transport.postMessage({ type: "commands", cmds: [] });
    expect(last()?.sent).toEqual([{ type: "commands", cmds: [] }]);
  });

  it("reads back the handler it was given", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const transport = createWorkerTransport();
    expect(transport.onmessage).toBeNull();
    const handler = (): void => undefined;
    transport.onmessage = handler;
    expect(transport.onmessage).toBe(handler);
  });

  it("delivers worker messages to the transport handler and detaches on null", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const transport = createWorkerTransport();
    const received: ServerMessage[] = [];
    transport.onmessage = (event) => received.push(event.data);
    const message: ServerMessage = { type: "error", message: "x" };
    last()?.onmessage?.({ data: message });
    expect(received).toEqual([message]);
    transport.onmessage = null;
    expect(last()?.onmessage).toBeNull();
  });

  it("maps worker onerror into an error server message", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const transport = createWorkerTransport();
    const received: ServerMessage[] = [];
    transport.onmessage = (event) => received.push(event.data);
    last()?.onerror?.({ message: "Uncaught SyntaxError" });
    last()?.onerror?.({ message: "" });
    expect(received).toEqual([
      { type: "error", message: "worker error: Uncaught SyntaxError" },
      { type: "error", message: "worker error: unknown" },
    ]);
  });

  it("maps worker onmessageerror into an error server message", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const transport = createWorkerTransport();
    const received: ServerMessage[] = [];
    transport.onmessage = (event) => received.push(event.data);
    last()?.onmessageerror?.();
    expect(received).toEqual([
      { type: "error", message: "worker message could not be deserialised" },
    ]);
  });

  it("drops worker failures while no handler is attached", () => {
    vi.stubGlobal("Worker", FakeWorker);
    createWorkerTransport();
    expect(() => {
      last()?.onerror?.({ message: "x" });
      last()?.onmessageerror?.();
    }).not.toThrow();
  });

  it("reaches SimClient.onError through the single error path", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const client = new SimClient(createWorkerTransport());
    const seen: string[] = [];
    client.onError((message) => seen.push(message));
    last()?.onerror?.({ message: "boom" });
    last()?.onmessageerror?.();
    last()?.onmessage?.({ data: { type: "error", message: "host says no" } });
    expect(seen).toEqual([
      "worker error: boom",
      "worker message could not be deserialised",
      "host says no",
    ]);
  });

  it("terminates the worker and detaches its handlers on close", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const transport = createWorkerTransport();
    transport.onmessage = () => undefined;
    transport.close();
    expect(last()?.terminated).toBe(true);
    expect(last()?.onmessage).toBeNull();
  });

  it("reports no worker error after close", () => {
    vi.stubGlobal("Worker", FakeWorker);
    const transport = createWorkerTransport();
    const seen: ServerMessage[] = [];
    transport.onmessage = (event) => seen.push(event.data);
    transport.close();
    last()?.onerror?.({ message: "late" });
    expect(seen).toEqual([]);
  });
});
