// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { mountUnderAttackView } from "../../src/game/underAttackView";
import rulesJson from "../../src/data/rules.json";
import { snapshotOfRows } from "../unit/support/snapshotFixtures";

function rig(): {
  root: HTMLElement;
  send: (tick: number, events: SnapshotMessage["events"]) => void;
  setPings: ReturnType<typeof vi.fn>;
  jumpTo: ReturnType<typeof vi.fn>;
  stop: () => void;
} {
  const root = document.createElement("div");
  const listeners: ((snapshot: SnapshotMessage) => void)[] = [];
  const setPings = vi.fn();
  const jumpTo = vi.fn();
  const stop = mountUnderAttackView({
    root,
    snapshots: {
      onSnapshot: (listener) => {
        listeners.push(listener);
        return () => {
          listeners.length = 0;
        };
      },
    },
    setPings,
    jumpTo,
  });
  return {
    root,
    send: (tick, events) => {
      listeners.forEach((listener) => {
        listener({ ...snapshotOfRows(tick, []), events });
      });
    },
    setPings,
    jumpTo,
    stop,
  };
}

const strike = { type: "assetAttacked", id: 4, owner: 0, x: 9, y: 6, structure: true };
const banner = (root: HTMLElement): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>(".ui-alert-banner");

describe("the under-attack view", () => {
  it("shows the line, pings the minimap and jumps to the struck tile on click", () => {
    const { root, send, setPings, jumpTo } = rig();
    send(3, [strike]);
    expect(banner(root)?.textContent).toBe("Base under attack");
    expect(setPings).toHaveBeenLastCalledWith([expect.objectContaining({ x: 9, y: 6 })]);
    banner(root)?.click();
    expect(jumpTo).toHaveBeenCalledWith({ x: 9, y: 6 });
  });

  it("keeps a ping for the asset alert's own lifetime, not the wyrm one or the banner one", () => {
    const { send, setPings } = rig();
    send(3, [strike]);
    const { minimapPingTicks } = rulesJson.assetAlert;
    expect(setPings).toHaveBeenLastCalledWith([
      expect.objectContaining({ expiresAtTick: 3 + minimapPingTicks }),
    ]);
    expect(minimapPingTicks).not.toBe(rulesJson.wyrmAlert.minimapPingTicks);
    expect(minimapPingTicks).not.toBe(rulesJson.wyrmAlert.bannerTicks);
  });

  it("does not jump when nothing has struck", () => {
    const { root, send, jumpTo } = rig();
    send(3, []);
    banner(root)?.click();
    expect(jumpTo).not.toHaveBeenCalled();
  });

  it("stays hidden and does not ping for an enemy asset", () => {
    const { root, send, setPings } = rig();
    send(3, [{ ...strike, owner: 1 }]);
    expect(banner(root)?.hidden).toBe(true);
    expect(setPings).toHaveBeenLastCalledWith([]);
  });

  it("removes the banner and stops listening on dispose", () => {
    const { root, send, setPings, stop } = rig();
    stop();
    send(3, [strike]);
    expect(banner(root)).toBeNull();
    expect(setPings).not.toHaveBeenCalled();
  });
});
