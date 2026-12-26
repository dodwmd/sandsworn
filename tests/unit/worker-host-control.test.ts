import { describe, expect, it } from "vitest";
import { SimHost, type LoopControl } from "../../src/worker/host";
import { initMessage, makeTestSim, recordingPort } from "./support/workerFixtures";

interface Rig {
  host: SimHost;
  port: ReturnType<typeof recordingPort>;
  calls: string[];
}

function rig(): Rig {
  const port = recordingPort();
  const host = new SimHost(port, makeTestSim);
  const calls: string[] = [];
  const loop: LoopControl = {
    pause: () => calls.push("pause"),
    resume: () => calls.push("resume"),
    setSpeed: (value) => calls.push(`speed ${String(value)}`),
  };
  host.bindLoop(loop);
  return { host, port, calls };
}

const errors = (port: ReturnType<typeof recordingPort>): string[] =>
  port.posted.flatMap(({ message }) => (message.type === "error" ? [message.message] : []));

describe("SimHost control routing", () => {
  it("routes pause, resume and speed to the loop", () => {
    const { host, calls, port } = rig();
    host.handle({ type: "control", action: "pause" });
    host.handle({ type: "control", action: "resume" });
    host.handle({ type: "control", action: "speed", value: 4 });
    expect(calls).toEqual(["pause", "resume", "speed 4"]);
    expect(port.posted).toEqual([]);
  });

  it.each([0, -2, Number.NaN, 9, "fast"])("answers an error for speed %s", (value) => {
    const { host, calls, port } = rig();
    host.handle({ type: "control", action: "speed", value });
    expect(calls).toEqual([]);
    expect(errors(port)).toEqual(["control.value must be a speed in (0, 8]"]);
  });

  it("answers an error for an unknown action", () => {
    const { host, calls, port } = rig();
    host.handle({ type: "control", action: "rewind" });
    expect(calls).toEqual([]);
    expect(errors(port)).toEqual(["control.action must be pause, resume or speed"]);
  });

  it("works before init because it only drives the loop", () => {
    const { host, calls } = rig();
    host.handle({ type: "control", action: "pause" });
    host.handle(initMessage);
    expect(calls).toEqual(["pause"]);
  });

  it("answers an error when no loop is bound", () => {
    const port = recordingPort();
    const host = new SimHost(port, makeTestSim);
    host.handle({ type: "control", action: "pause" });
    expect(errors(port)).toEqual(["control received without a running loop"]);
  });
});
