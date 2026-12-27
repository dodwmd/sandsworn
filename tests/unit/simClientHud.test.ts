import { describe, expect, it } from "vitest";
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
  powerProduced: 0,
  powerUsed: 0,
  queue: [],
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
