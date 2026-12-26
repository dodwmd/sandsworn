import type { ClientMessage, ServerMessage } from "../../../src/game/protocol";
import type { WorkerTransport } from "../../../src/game/workerTransport";

export interface FakeWorkerTransport extends WorkerTransport {
  readonly posted: ClientMessage[];
  closed: number;
  deliver(message: ServerMessage): void;
}

export function fakeWorkerTransport(): FakeWorkerTransport {
  const transport: FakeWorkerTransport = {
    posted: [],
    closed: 0,
    onmessage: null,
    postMessage(message) {
      transport.posted.push(message);
    },
    close() {
      transport.closed++;
    },
    deliver(message) {
      transport.onmessage?.({ data: message });
    },
  };
  return transport;
}

export function transportFactory(): {
  create: () => FakeWorkerTransport;
  created: FakeWorkerTransport[];
} {
  const created: FakeWorkerTransport[] = [];
  return {
    created,
    create: () => {
      const next = fakeWorkerTransport();
      created.push(next);
      return next;
    },
  };
}
