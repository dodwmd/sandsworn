import type {
  ClientMessage,
  ControlMessage,
  GameCommand,
  InitMessage,
  ServerMessage,
} from "../game/protocol";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { Sim } from "../sim/tick";
import { parseClientMessage } from "./messages";
import { GlintMemory } from "./glintMemory";
import { joinDeltas, snapshotWith, stepDelta, type StepDelta } from "./snapshotMessage";

export interface HostPort {
  postMessage(message: ServerMessage, transfer: ArrayBuffer[]): void;
}

export interface LoopControl {
  pause(): void;
  resume(): void;
  setSpeed(multiplier: number): void;
}

export type SimFactory = (init: InitMessage) => Sim;

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export class SimHost {
  private sim: Sim | undefined;
  private disposed = false;
  private glintMemory = new GlintMemory();
  private loop: LoopControl | undefined;
  private pending: StepDelta[] = [];

  constructor(
    private readonly port: HostPort,
    private readonly createSim: SimFactory,
  ) {}

  handle(data: unknown): void {
    if (this.disposed) return;
    const parsed = parseClientMessage(data);
    if (!parsed.ok) this.fail(parsed.error);
    else this.route(parsed.message);
  }

  bindLoop(loop: LoopControl): void {
    this.loop = loop;
  }

  step(): void {
    const { sim } = this;
    if (!sim) return;
    try {
      const delta = stepDelta(sim, sim.step(), LOCAL_PLAYER, this.glintMemory);
      this.pending.push(delta);
    } catch (error) {
      this.abandon(`step failed: ${describe(error)}`);
    }
  }

  publish(): void {
    const { sim } = this;
    if (!sim) return;
    const deltas = this.pending;
    this.pending = [];
    try {
      const { message, transfer } = snapshotWith(sim, LOCAL_PLAYER, joinDeltas(deltas));
      this.port.postMessage(message, transfer);
    } catch (error) {
      this.abandon(`snapshot failed: ${describe(error)}`);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.sim = undefined;
  }

  private route(message: ClientMessage): void {
    if (message.type === "init") this.initialise(message);
    else if (message.type === "control") this.control(message);
    else this.submit(message.cmds);
  }

  private control(message: ControlMessage): void {
    const { loop } = this;
    if (!loop) {
      this.fail("control received without a running loop");
    } else if (message.action === "speed") {
      loop.setSpeed(message.value);
    } else if (message.action === "pause") {
      loop.pause();
    } else {
      loop.resume();
    }
  }

  private initialise(init: InitMessage): void {
    try {
      this.sim = this.createSim(init);
      this.pending = [];
      this.glintMemory = new GlintMemory();
    } catch (error) {
      this.sim = undefined;
      this.fail(`init failed: ${describe(error)}`);
    }
  }

  private submit(cmds: readonly GameCommand[]): void {
    const { sim } = this;
    if (!sim) {
      this.fail("commands received before init");
      return;
    }
    for (const command of cmds) sim.submit(command, LOCAL_PLAYER);
  }

  private abandon(message: string): void {
    this.sim = undefined;
    this.fail(message);
  }

  private fail(message: string): void {
    this.port.postMessage({ type: "error", message }, []);
  }
}
