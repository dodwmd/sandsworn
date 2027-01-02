import { describe, expect, it } from "vitest";
import { NO_LEGS } from "./support/legRows";
import type { HudRecord, ServerMessage } from "../../src/game/protocol";
import { SimClient, type Transport } from "../../src/game/simClient";
import { snapshotOfRows } from "./support/snapshotFixtures";

function makeClient(): { client: SimClient; deliver: (message: ServerMessage) => void } {
  const transport: Transport = { postMessage: () => undefined, onmessage: null };
  const client = new SimClient(transport);
  return { client, deliver: (message) => transport.onmessage?.({ data: message }) };
}

const hudOf = (supplies: number): HudRecord => ({
  supplies,
  committed: 0,
  powerProduced: 0,
  powerUsed: 0,
  queue: [],
  rallies: [],
  repairs: [],
  queuedLegs: NO_LEGS,
});

const withHud = (tick: number, supplies: number): ServerMessage => ({
  ...snapshotOfRows(tick, []),
  hud: hudOf(supplies),
});

describe("SimClient hud", () => {
  it("has no hud before the first snapshot", () => {
    expect(makeClient().client.hud).toBeUndefined();
  });

  it("exposes the latest hud and notifies subscribers each snapshot", () => {
    const { client, deliver } = makeClient();
    const seen: number[] = [];
    client.onHud((hud) => seen.push(hud.supplies));
    deliver(withHud(1, 500));
    deliver(withHud(2, 450));
    expect(seen).toEqual([500, 450]);
    expect(client.hud?.supplies).toBe(450);
  });

  it("updates the latest hud before any snapshot listener runs", () => {
    const { client, deliver } = makeClient();
    const seen: (number | undefined)[] = [];
    client.onSnapshot(() => seen.push(client.hud?.supplies));
    deliver(withHud(1, 321));
    expect(seen).toEqual([321]);
  });

  it("delivers the snapshot to snapshot listeners before hud listeners", () => {
    const { client, deliver } = makeClient();
    const order: string[] = [];
    client.onHud(() => order.push("hud"));
    client.onSnapshot(() => order.push("snapshot"));
    deliver(withHud(1, 1));
    expect(order).toEqual(["snapshot", "hud"]);
  });

  it("still reaches later hud listeners when one unsubscribes while being called", () => {
    const { client, deliver } = makeClient();
    const seen: string[] = [];
    const stopFirst = client.onHud(() => {
      seen.push("first");
      stopFirst();
    });
    client.onHud(() => seen.push("second"));
    deliver(withHud(1, 1));
    expect(seen).toEqual(["first", "second"]);
  });

  it("stops notifying after unsubscribe and ignores error messages", () => {
    const { client, deliver } = makeClient();
    const seen: number[] = [];
    const stop = client.onHud((hud) => seen.push(hud.supplies));
    deliver({ type: "error", message: "x" });
    stop();
    deliver(withHud(1, 5));
    expect(seen).toEqual([]);
    expect(client.hud?.supplies).toBe(5);
  });
});
