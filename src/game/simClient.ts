import type {
  ClientMessage,
  GameCommand,
  InitMessage,
  ServerMessage,
  SnapshotMessage,
} from "./protocol";

export interface Transport {
  postMessage(message: ClientMessage): void;
  onmessage: ((event: { readonly data: ServerMessage }) => void) | null;
}

export type SnapshotListener = (snapshot: SnapshotMessage) => void;

export class SimClient {
  private pending: GameCommand[] = [];
  private readonly listeners: SnapshotListener[] = [];

  constructor(private readonly transport: Transport) {
    transport.onmessage = (event) => {
      if (event.data.type !== "snapshot") return;
      for (const listener of this.listeners) listener(event.data);
    };
  }

  init(options: Omit<InitMessage, "type">): void {
    this.transport.postMessage({ type: "init", ...options });
  }

  submit(commands: readonly GameCommand[]): void {
    this.pending.push(...commands);
  }

  flush(): void {
    if (this.pending.length === 0) return;
    this.transport.postMessage({ type: "commands", cmds: this.pending });
    this.pending = [];
  }

  onSnapshot(listener: SnapshotListener): void {
    this.listeners.push(listener);
  }
}
