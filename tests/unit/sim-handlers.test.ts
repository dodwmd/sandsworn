import { describe, expect, it } from "vitest";
import type { Command, RejectReason } from "../../src/sim/commands";
import { Sim, type CommandHandler } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";

const player = { id: 0, factionId: "x", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false };
const stop: Command = { type: "queueStructure", player: 0, structureId: "plant" };

function makeSim(): Sim {
  return new Sim(createWorld({ width: 8, height: 8, seed: 1, players: [player] }));
}

function stepWith(sim: Sim, command: Command): ReturnType<Sim["step"]> {
  sim.submit(command, 0);
  return sim.step();
}

describe("Sim command handlers", () => {
  it("runs every handler in registration order for an accepted command", () => {
    const sim = makeSim();
    const calls: string[] = [];
    const named =
      (name: string): CommandHandler =>
      () => {
        calls.push(name);
        return null;
      };
    sim.handlers.push(named("first"), named("second"), named("third"));
    stepWith(sim, stop);
    expect(calls).toEqual(["first", "second", "third"]);
    expect(sim.log).toHaveLength(1);
  });

  it("stops at the first rejection, reports it and does not log the command", () => {
    const sim = makeSim();
    const calls: string[] = [];
    const reject: RejectReason = "notAllowed";
    sim.handlers.push(
      () => {
        calls.push("first");
        return null;
      },
      () => {
        calls.push("second");
        return reject;
      },
      () => {
        calls.push("third");
        return null;
      },
    );
    const events = stepWith(sim, stop);
    expect(calls).toEqual(["first", "second"]);
    expect(events).toContainEqual({ type: "commandRejected", reason: reject, player: 0 });
    expect(sim.log).toEqual([]);
  });

  it("never runs handlers for a command that failed validation", () => {
    const sim = makeSim();
    let called = false;
    sim.handlers.push(() => {
      called = true;
      return null;
    });
    sim.submit({ type: "nonsense" } as unknown as Command, 0);
    const events = sim.step();
    expect(called).toBe(false);
    expect(events).toContainEqual({ type: "commandRejected", reason: "unknownCommand", player: 0 });
    expect(sim.log).toEqual([]);
  });
});
