import { describe, expect, it } from "vitest";
import type { ClientMessage } from "../../src/game/protocol";
import { SimClient, type Transport } from "../../src/game/simClient";

function makeClient(): { client: SimClient; sent: ClientMessage[] } {
  const sent: ClientMessage[] = [];
  const transport: Transport = { postMessage: (m) => sent.push(m), onmessage: null };
  return { client: new SimClient(transport), sent };
}

describe("SimClient control", () => {
  it("sends pause, resume and speed immediately", () => {
    const { client, sent } = makeClient();
    client.pause();
    client.resume();
    client.setSpeed(2);
    expect(sent).toEqual([
      { type: "control", action: "pause" },
      { type: "control", action: "resume" },
      { type: "control", action: "speed", value: 2 },
    ]);
  });

  it("does not disturb queued commands", () => {
    const { client, sent } = makeClient();
    client.submit([{ type: "stop", unitIds: [1] }]);
    client.pause();
    client.flush();
    expect(sent.map((m) => m.type)).toEqual(["control", "commands"]);
  });
});
