// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_LEGS } from "./support/legRows";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import type { HudRecord } from "../../src/game/protocol";
import { SimClient } from "../../src/game/simClient";
import { PlacementMode } from "../../src/ui/placement";
import { selectionPorts } from "./support/selectionPorts";
import { createDefLookup } from "../../src/sim/defs";
import { requireFaction } from "./support/shippedData";
import { transportFactory } from "./support/fakeWorkerTransport";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const unit = [...data.units.values()][0];
const unitIndex = defs.unit(unit.id)?.index ?? -1;
const context = {
  defs,
  faction: requireFaction(data, "meridian"),
  queueLimit: 5,
  slabCost: 20,
  sellRefundPercent: 50,
  stormSchedules: [],
  repairCostPercent: 25,
  repairHpPerSecond: 20,
  submit: vi.fn(),
  placement: new PlacementMode(0),
  ...selectionPorts(),
};
const noSnapshots = (): (() => void) => () => undefined;

function record(overrides: Partial<HudRecord> = {}): HudRecord {
  return {
    supplies: 500,
    committed: 100,
    powerProduced: 10,
    powerUsed: 4,
    queue: [],
    rallies: [],
    repairs: [],
    queuedLegs: NO_LEGS,
    ...overrides,
  };
}

function setup(): { root: HTMLElement; stop: () => void; send: (hud: HudRecord) => void } {
  const transport = transportFactory().create();
  const client = new SimClient(transport);
  const root = document.createElement("div");
  const stop = mountBattleHud(root, client, context);
  const send = (hud: HudRecord): void => {
    transport.deliver({ ...snapshotOfRows(1, []), hud });
  };
  return { root, stop, send };
}

let stopAll: (() => void) | undefined;
afterEach(() => {
  stopAll?.();
  stopAll = undefined;
});

describe("battle hud", () => {
  it("mounts a panel and shows each hud record delivered", () => {
    const { root, stop, send } = setup();
    stopAll = stop;
    send(record());
    expect(root.textContent).toContain("Glint 500");
    send(record({ supplies: 575 }));
    expect(root.textContent).toContain("Glint 575");
  });

  it("names queue entries from the def index", () => {
    const { root, stop, send } = setup();
    stopAll = stop;
    send(
      record({
        queue: [{ id: 1, producer: 2, kind: "unit", def: unitIndex, progress: 0.5, ready: false }],
      }),
    );
    expect(root.querySelector(".ui-hud-entry-label")?.textContent).toBe(`${unit.name} 50%`);
  });

  it.each([-1, 9999])("labels def index %i that names no def as Unknown", (def) => {
    const { root, stop, send } = setup();
    stopAll = stop;
    send(record({ queue: [{ id: 1, producer: 2, kind: "unit", def, progress: 0, ready: false }] }));
    expect(root.querySelector(".ui-hud-entry-label")?.textContent).toBe("Unknown 0%");
  });

  it("unsubscribes from the hud feed on dispose", () => {
    const unsubscribe = vi.fn();
    const unsubscribeSnapshot = vi.fn();
    const stop = mountBattleHud(
      document.createElement("div"),
      { hud: undefined, onHud: () => unsubscribe, onSnapshot: () => unsubscribeSnapshot },
      context,
    );
    stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(unsubscribeSnapshot).toHaveBeenCalledTimes(1);
  });

  it("shows the client's latest record at once and stays hidden when there is none", () => {
    const empty = document.createElement("div");
    const none = mountBattleHud(
      empty,
      { hud: undefined, onHud: noSnapshots, onSnapshot: noSnapshots },
      context,
    );
    expect(empty.querySelector<HTMLElement>(".ui-hud")?.hidden).toBe(true);
    none();
    const seeded = document.createElement("div");
    const stop = mountBattleHud(
      seeded,
      { hud: record(), onHud: noSnapshots, onSnapshot: noSnapshots },
      context,
    );
    expect(seeded.textContent).toContain("Glint 500");
    stop();
  });

  it("removes the panel and stops listening on dispose", () => {
    const { root, stop, send } = setup();
    stop();
    expect(root.children).toHaveLength(0);
    send(record());
    expect(root.children).toHaveLength(0);
  });
});
