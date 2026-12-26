import type { ClientMessage, ServerMessage } from "./protocol";
import type { Transport } from "./simClient";

type Handler = Transport["onmessage"];

export function createWorkerTransport(): Transport {
  const worker = new Worker(new URL("../worker/sim.worker.ts", import.meta.url), {
    type: "module",
  });
  let handler: Handler = null;
  return {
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
