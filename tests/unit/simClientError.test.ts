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

describe("SimClient unsubscribe", () => {
  it("stops delivering snapshots and errors after the returned function is called", () => {
    const { client, deliver } = makeClient();
    const seen: string[] = [];
    const stopSnapshots = client.onSnapshot((snapshot) => seen.push(`s${String(snapshot.tick)}`));
    const stopErrors = client.onError((message) => seen.push(message));
    stopSnapshots();
    stopErrors();
    deliver({ type: "error", message: "late" });
    deliver({
      type: "snapshot",
      tick: 1,
      entities: {
        id: new Uint32Array(0),
        x: new Float32Array(0),
        y: new Float32Array(0),
        hp: new Int32Array(0),
        owner: new Uint8Array(0),
        def: new Uint16Array(0),
        kind: new Uint8Array(0),
      },
      events: [],
      vis: new Uint8Array(0),
    });
    expect(seen).toEqual([]);
  });

  it("only removes the listener that was unsubscribed", () => {
    const { client, deliver } = makeClient();
    const seen: string[] = [];
    const stopFirst = client.onError((message) => seen.push(`a:${message}`));
    client.onError((message) => seen.push(`b:${message}`));
    stopFirst();
    stopFirst();
    deliver({ type: "error", message: "x" });
    expect(seen).toEqual(["b:x"]);
  });

  it("still reaches later listeners when one unsubscribes while being called", () => {
    const { client, deliver } = makeClient();
    const seen: string[] = [];
    const stopFirst = client.onError(() => {
      seen.push("first");
      stopFirst();
    });
    client.onError(() => seen.push("second"));
    deliver({ type: "error", message: "x" });
    expect(seen).toEqual(["first", "second"]);
  });

  it("still reaches later snapshot listeners when one unsubscribes while being called", () => {
    const { client, deliver } = makeClient();
    const seen: string[] = [];
    const stopFirst = client.onSnapshot(() => {
      seen.push("first");
      stopFirst();
    });
    client.onSnapshot(() => seen.push("second"));
    deliver({
      type: "snapshot",
      tick: 1,
      entities: {
        id: new Uint32Array(0),
        x: new Float32Array(0),
        y: new Float32Array(0),
        hp: new Int32Array(0),
        owner: new Uint8Array(0),
        def: new Uint16Array(0),
        kind: new Uint8Array(0),
      },
      events: [],
      vis: new Uint8Array(0),
    });
    expect(seen).toEqual(["first", "second"]);
  });
});
