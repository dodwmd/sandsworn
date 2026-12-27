import type { ClientMessage, ServerMessage } from "./protocol";
import type { Transport } from "./simClient";

type Handler = Transport["onmessage"];

export interface WorkerTransport extends Transport {
  close(): void;
}

export function createWorkerTransport(): WorkerTransport {
  const worker = new Worker(new URL("../worker/sim.worker.ts", import.meta.url), {
    type: "module",
  });
  let handler: Handler = null;
  const reportError = (message: string): void => {
    handler?.({ data: { type: "error", message } });
  };
  worker.onerror = (event) => {
    reportError(`worker error: ${event.message || "unknown"}`);
  };
  worker.onmessageerror = () => {
    reportError("worker message could not be deserialised");
  };
  return {
    close: () => {
      handler = null;
      worker.onmessage = null;
      worker.terminate();
    },
    postMessage: (message: ClientMessage) => {
      worker.postMessage(message);
    },
    get onmessage(): Handler {
      return handler;
    },
    set onmessage(next: Handler) {
      handler = next;
      worker.onmessage = next
        ? (event: MessageEvent<ServerMessage>) => {
            next({ data: event.data });
          }
        : null;
    },
  };
}
