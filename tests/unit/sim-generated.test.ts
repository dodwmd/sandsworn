import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { Sim } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";

const seat = { id: 0, factionId: "x", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false };
const command: Command = { type: "queueStructure", player: 0, structureId: "plant" };

function makeSim(): Sim {
  return new Sim(createWorld({ width: 8, height: 8, seed: 1, players: [seat] }));
}

describe("Sim.submitGenerated", () => {
  it("runs the handlers like a submitted command and keeps it out of the replay log", () => {
    const sim = makeSim();
    const seen: Command[] = [];
    sim.handlers.push((_world, _player, accepted) => {
      seen.push(accepted);
      return null;
    });
    sim.submitGenerated(command, 0);
    sim.step();
    expect(seen).toEqual([command]);
    expect(sim.log).toEqual([]);
    expect(sim.generatedLog).toEqual([{ tick: 0, player: 0, command }]);
  });

  it("validates it and reports a rejection, logging nothing", () => {
    const sim = makeSim();
    sim.submitGenerated({ type: "nonsense" }, 0);
    expect(sim.step()).toEqual([{ type: "commandRejected", reason: "unknownCommand", player: 0 }]);
    expect(sim.generatedLog).toEqual([]);
  });

  it("answers a handler rejection with an event and no log entry", () => {
    const sim = makeSim();
    sim.handlers.push(() => "notAllowed");
    sim.submitGenerated(command, 0);
    expect(sim.step()).toEqual([{ type: "commandRejected", reason: "notAllowed", player: 0 }]);
    expect(sim.generatedLog).toEqual([]);
  });

  it("applies human and generated commands in submission order, each to its own log", () => {
    const sim = makeSim();
    const other: Command = { type: "queueStructure", player: 0, structureId: "mill" };
    const seen: Command[] = [];
    sim.handlers.push((_world, _player, accepted) => {
      seen.push(accepted);
      return null;
    });
    sim.submitGenerated(other, 0);
    sim.submit(command, 0);
    sim.step();
    expect(seen).toEqual([other, command]);
    expect(sim.log).toEqual([{ tick: 0, player: 0, command }]);
    expect(sim.generatedLog).toEqual([{ tick: 0, player: 0, command: other }]);
  });

  it("returns copies of both logs", () => {
    const sim = makeSim();
    sim.submitGenerated(command, 0);
    sim.step();
    sim.generatedLog.pop();
    expect(sim.generatedLog).toHaveLength(1);
  });

  it("treats a malformed generated command as a rejection", () => {
    const sim = makeSim();
    sim.submitGenerated(
      {
        type: "stop",
        get unitIds(): never {
          throw new Error("boom");
        },
      },
      0,
    );
    expect(sim.step()).toEqual([
      { type: "commandRejected", reason: "malformedCommand", player: 0 },
    ]);
  });
});
