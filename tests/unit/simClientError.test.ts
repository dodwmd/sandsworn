import { describe, expect, it } from "vitest";
import type { ServerMessage } from "../../src/game/protocol";
import { SimClient, type Transport } from "../../src/game/simClient";

function makeClient(): { client: SimClient; deliver: (message: ServerMessage) => void } {
  const transport: Transport = { postMessage: () => undefined, onmessage: null };
  const client = new SimClient(transport);
  return {
    client,
    deliver: (message) => transport.onmessage?.({ data: message }),
  };
}

describe("SimClient errors", () => {
  it("passes worker error messages to every error listener", () => {
    const { client, deliver } = makeClient();
    const seen: string[] = [];
    client.onError((message) => seen.push(`a:${message}`));
    client.onError((message) => seen.push(`b:${message}`));
    deliver({ type: "error", message: "boom" });
    expect(seen).toEqual(["a:boom", "b:boom"]);
  });

  it("keeps errors and snapshots on separate listeners", () => {
    const { client, deliver } = makeClient();
    const errors: string[] = [];
    const ticks: number[] = [];
    client.onError((message) => errors.push(message));
    client.onSnapshot((snapshot) => ticks.push(snapshot.tick));
    deliver({ type: "error", message: "x" });
    expect(ticks).toEqual([]);
    expect(errors).toEqual(["x"]);
  });
});
