import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkerTransport } from "../../src/game/workerTransport";
import type { ServerMessage } from "../../src/game/protocol";

class FakeWorker {
  static readonly created: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  sent: unknown[] = [];
  constructor(
    readonly url: URL,
    readonly options: unknown,
  ) {
    FakeWorker.created.push(this);
  }
  postMessage(message: unknown): void {
    this.sent.push(message);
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
});
