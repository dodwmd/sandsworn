import type { GameCommand, InitMessage, ServerMessage } from "../game/protocol";
import type { Command } from "../sim/commands";
import type { Sim } from "../sim/tick";
import { parseClientMessage } from "./messages";
import { buildSnapshot } from "./snapshotMessage";

export const LOCAL_PLAYER = 0;

export interface HostPort {
  postMessage(message: ServerMessage, transfer: ArrayBuffer[]): void;
}

export type SimFactory = (init: InitMessage) => Sim;

export class SimHost {
  private sim: Sim | undefined;
  private disposed = false;

  constructor(
    private readonly port: HostPort,
    private readonly createSim: SimFactory,
  ) {}

  handle(data: unknown): void {
    if (this.disposed) return;
    const parsed = parseClientMessage(data);
    if (!parsed.ok) this.fail(parsed.error);
    else if (parsed.message.type === "init") this.initialise(parsed.message);
    else this.submit(parsed.message.cmds);
  }

  tick(): void {
    if (!this.sim) return;
    const events = this.sim.step();
    const { message, transfer } = buildSnapshot(this.sim, events);
    this.port.postMessage(message, transfer);
  }

  dispose(): void {
    this.disposed = true;
    this.sim = undefined;
  }

  private initialise(init: InitMessage): void {
    try {
      this.sim = this.createSim(init);
    } catch (error) {
      this.sim = undefined;
      this.fail(`init failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private submit(cmds: readonly GameCommand[]): void {
    const { sim } = this;
    if (!sim) {
      this.fail("commands received before init");
      return;
    }
    for (const command of cmds) sim.submit(command as unknown as Command, LOCAL_PLAYER);
  }

  private fail(message: string): void {
    this.port.postMessage({ type: "error", message }, []);
  }
}
