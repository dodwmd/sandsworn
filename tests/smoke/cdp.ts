export interface Cdp {
  send(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs?: number,
  ): Promise<Record<string, unknown>>;
  onEvent(handler: (method: string, params: Record<string, unknown>) => void): void;
  close(): void;
}

interface Message {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
}

type EventHandler = (method: string, params: Record<string, unknown>) => void;
type Pending = Map<number, (outcome: Message | Error) => void>;

const CALL_TIMEOUT_MS = 30000;

function opened(socket: WebSocket, url: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => {
      resolve();
    });
    socket.addEventListener("error", () => {
      reject(new Error(`cannot connect to ${url}`));
    });
  });
}

function rejectAll(pending: Pending, reason: string): void {
  for (const settle of pending.values()) settle(new Error(reason));
}

function route(message: Message, pending: Pending, handlers: EventHandler[]): void {
  if (message.id !== undefined) pending.get(message.id)?.(message);
  else if (message.method)
    for (const handler of handlers) handler(message.method, message.params ?? {});
}

export async function connect(url: string, callTimeoutMs = CALL_TIMEOUT_MS): Promise<Cdp> {
  const socket = new WebSocket(url);
  await opened(socket, url);
  const pending: Pending = new Map();
  const handlers: EventHandler[] = [];
  let closed = false;
  const lose = (reason: string) => () => {
    closed = true;
    rejectAll(pending, reason);
  };
  socket.addEventListener("message", (event) => {
    route(JSON.parse(String(event.data)) as Message, pending, handlers);
  });
  socket.addEventListener("close", lose("the browser connection closed"));
  socket.addEventListener("error", lose("the browser connection failed"));
  let nextId = 0;
  return {
    send(method, params = {}, timeoutMs = callTimeoutMs) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        if (closed) {
          reject(new Error(`${method}: the browser connection is closed`));
          return;
        }
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`${method}: no reply within ${String(timeoutMs)} ms`));
        }, timeoutMs);
        pending.set(id, (outcome) => {
          clearTimeout(timer);
          pending.delete(id);
          if (outcome instanceof Error) reject(new Error(`${method}: ${outcome.message}`));
          else if (outcome.error) reject(new Error(`${method}: ${outcome.error.message}`));
          else resolve(outcome.result ?? {});
        });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    onEvent(handler) {
      handlers.push(handler);
    },
    close() {
      socket.close();
    },
  };
}
