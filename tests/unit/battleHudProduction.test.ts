// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import type { HudRecord, SnapshotMessage } from "../../src/game/protocol";
import { SimClient } from "../../src/game/simClient";
import { PlacementMode } from "../../src/ui/placement";
import { selectionPorts } from "./support/selectionPorts";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { requireFaction } from "./support/shippedData";
import { transportFactory } from "./support/fakeWorkerTransport";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const faction = requireFaction(data, "meridian");
const BARRACKS_ID = 10;
const barracks = {
  id: BARRACKS_ID,
  x: 4,
  y: 4,
  owner: 0,
  kind: EntityKind.structure,
  def: defs.structure("barracks")?.index ?? -1,
};

function setup(): {
  root: HTMLElement;
  submit: ReturnType<typeof vi.fn>;
  stop: () => void;
  deliver: (overrides?: Partial<SnapshotMessage>) => void;
} {
  const transport = transportFactory().create();
  const client = new SimClient(transport);
  const root = document.createElement("div");
  const submit = vi.fn();
  const stop = mountBattleHud(root, client, {
    defs,
    faction,
    queueLimit: 5,
    slabCost: 20,
    sellRefundPercent: 50,
    submit,
    placement: new PlacementMode(0),
    ...selectionPorts(),
  });
  const deliver = (overrides: Partial<SnapshotMessage> = {}): void => {
    const hud: HudRecord = { ...EMPTY_HUD, supplies: 1000 };
    transport.deliver({ ...snapshotOfRows(1, [barracks]), hud, ...overrides });
  };
  return { root, submit, stop, deliver };
}

let stopAll: (() => void) | undefined;
afterEach(() => {
  stopAll?.();
  stopAll = undefined;
});

const productionButton = (root: HTMLElement, name: string): HTMLButtonElement | undefined =>
  [...root.querySelectorAll<HTMLButtonElement>(".ui-production button")].find((b) =>
    b.textContent.startsWith(name),
  );

describe("battle hud production", () => {
  it("queues the unit on an own producer with the exact command when clicked", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    productionButton(root, "Rifle Squad")?.click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "queueUnit", player: 0, producerId: BARRACKS_ID, unitId: "infantry" },
    ]);
  });

  it("disables a unit with no producer and a click sends nothing", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const tank = productionButton(root, "Medium Tank");
    expect(tank?.disabled).toBe(true);
    expect(tank?.textContent).toContain("Needs Vehicle Factory");
    tank?.click();
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends nothing when a click arrives for a unit no producer can build", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const tank = productionButton(root, "Medium Tank");
    if (tank) tank.disabled = false;
    tank?.click();
    expect(submit).not.toHaveBeenCalled();
  });

  it("shows queue progress and a cancel button that cancels that item", () => {
    const { root, submit, stop, deliver } = setup();
    stopAll = stop;
    const infantry = defs.unit("infantry")?.index ?? -1;
    const queue = [{ id: 7, producer: BARRACKS_ID, kind: "unit" as const, def: infantry }].map(
      (entry) => ({ ...entry, progress: 0.5, ready: false }),
    );
    deliver({ hud: { ...EMPTY_HUD, supplies: 1000, queue } });
    expect(productionButton(root, "Rifle Squad")?.textContent).toContain("x1 50%");
    root.querySelector<HTMLButtonElement>(".ui-hud-queue button")?.click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([{ type: "cancelQueue", player: 0, itemId: 7 }]);
  });

  it("shows a short message when the sim rejects a command", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver({ events: [{ type: "commandRejected", reason: "queueFull", player: 0 }] });
    expect(root.querySelector<HTMLElement>(".ui-hud-notice")?.textContent).toBe("Queue is full");
  });

  it("lays the status panel and the production menu out in one shared column", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    const column = root.querySelector(".ui-side");
    expect(column?.querySelector(".ui-hud")).not.toBeNull();
    expect(column?.querySelector(".ui-production")).not.toBeNull();
  });

  it("builds the menu from the snapshot's own hud record", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver({ hud: { ...EMPTY_HUD, supplies: 50 } });
    expect(productionButton(root, "Rifle Squad")?.textContent).toContain("Not enough glint");
  });

  it("removes the production menu and stops listening on dispose", () => {
    const { root, stop, deliver } = setup();
    deliver();
    stop();
    expect(root.children).toHaveLength(0);
    deliver();
    expect(root.children).toHaveLength(0);
  });
});
