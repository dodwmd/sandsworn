import type {
  ClientMessage,
  GameCommand,
  HudRecord,
  InitMessage,
  ServerMessage,
  SnapshotMessage,
} from "./protocol";

export interface Transport {
  postMessage(message: ClientMessage): void;
  onmessage: ((event: { readonly data: ServerMessage }) => void) | null;
}

export type Unsubscribe = () => void;
export type SnapshotListener = (snapshot: SnapshotMessage) => void;
export type HudListener = (hud: HudRecord) => void;
export type ErrorListener = (message: string) => void;

function subscribe<T>(listeners: T[], listener: T): Unsubscribe {
  listeners.push(listener);
  return () => {
    const index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
  };
}

export class SimClient {
  private pending: GameCommand[] = [];
  private readonly listeners: SnapshotListener[] = [];
  private readonly errorListeners: ErrorListener[] = [];
  private readonly hudListeners: HudListener[] = [];
  private latestHud: HudRecord | undefined;

  constructor(private readonly transport: Transport) {
    transport.onmessage = (event) => {
      const { data } = event;
      if (data.type === "error") {
        for (const listener of [...this.errorListeners]) listener(data.message);
        return;
      }
      this.latestHud = data.hud;
      for (const listener of [...this.listeners]) listener(data);
      for (const listener of [...this.hudListeners]) listener(data.hud);
    };
  }

  get hud(): HudRecord | undefined {
    return this.latestHud;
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

  pause(): void {
    this.transport.postMessage({ type: "control", action: "pause" });
  }

  resume(): void {
    this.transport.postMessage({ type: "control", action: "resume" });
  }

  setSpeed(multiplier: number): void {
    this.transport.postMessage({ type: "control", action: "speed", value: multiplier });
  }

  onSnapshot(listener: SnapshotListener): Unsubscribe {
    return subscribe(this.listeners, listener);
  }

  onHud(listener: HudListener): Unsubscribe {
    return subscribe(this.hudListeners, listener);
  }

  onError(listener: ErrorListener): Unsubscribe {
    return subscribe(this.errorListeners, listener);
  }
}
