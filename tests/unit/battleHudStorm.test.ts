// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import type { SnapshotMessage } from "../../src/game/protocol";
import { SimClient } from "../../src/game/simClient";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { createDefLookup } from "../../src/sim/defs";
import { stormScheduleOf } from "../../src/sim/stormSchedule";
import { PlacementMode } from "../../src/ui/placement";
import { SelectionStore } from "../../src/ui/selectionStore";
import { transportFactory } from "./support/fakeWorkerTransport";
import { requireFaction } from "./support/shippedData";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const harvester = defs.unit("harvester")?.index ?? -1;
const START = 100 * TICKS_PER_SECOND;
const storm = stormScheduleOf(
  {
    warnTicks: 30 * TICKS_PER_SECOND,
    startTick: START,
    durationTicks: 20 * TICKS_PER_SECOND,
    dir: 0,
    speed: 250,
    width: 6,
    damage: 1,
  },
  { width: 40, height: 24 },
);
const unit: Row = { id: 7, x: 1, y: 1, owner: 0, def: harvester };
const STORM_LINE = "In the storm: find cover";

function mounted(): {
  root: HTMLElement;
  selection: SelectionStore;
  deliver: (tick: number, events?: unknown[]) => void;
} {
  const transport = transportFactory().create();
  const root = document.createElement("div");
  const selection = new SelectionStore();
  stop = mountBattleHud(root, new SimClient(transport), {
    defs,
    faction: requireFaction(data, "meridian"),
    queueLimit: 5,
    slabCost: 20,
    sellRefundPercent: 50,
    submit: vi.fn(),
    placement: new PlacementMode(0),
    selection,
    unitDefOf: createUnitDefLookup(data),
    stormSchedules: [storm],
  });
  const deliver = (tick: number, events: unknown[] = []): void => {
    transport.deliver({
      ...snapshotOfRows(tick, [unit, { ...unit, id: 8 }]),
      events,
    } as SnapshotMessage);
  };
  return { root, selection, deliver };
}

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
});

const stripOf = (root: HTMLElement): HTMLElement | null => root.querySelector(".ui-toast-storm");
const selectionText = (root: HTMLElement): string =>
  root.querySelector(".ui-selection")?.textContent ?? "";

describe("the battle HUD storm strip", () => {
  it("is hidden until the warning starts, counts down, then reads Glass storm", () => {
    const { root, deliver } = mounted();
    deliver(1);
    expect(stripOf(root)?.hidden).toBe(true);
    deliver(START - 25 * TICKS_PER_SECOND);
    expect(stripOf(root)?.hidden).toBe(false);
    expect(stripOf(root)?.textContent).toBe("Glass storm in 0:25 from the W");
    deliver(START + 1);
    expect(stripOf(root)?.textContent).toBe("Glass storm");
    deliver(START + 20 * TICKS_PER_SECOND);
    expect(stripOf(root)?.hidden).toBe(true);
  });

  it("stays outside the side column so the top region never grows", () => {
    const { root, deliver } = mounted();
    deliver(START + 1);
    const strip = stripOf(root);
    expect(strip).not.toBeNull();
    expect(root.querySelector(".ui-side")?.contains(strip)).toBe(false);
  });
});

describe("the battle HUD storm warning on a selected unit", () => {
  it("shows the line while the snapshot reports the unit hit, and drops it after", () => {
    const { root, selection, deliver } = mounted();
    deliver(START + 1);
    selection.set([7]);
    expect(selectionText(root)).not.toContain(STORM_LINE);
    deliver(START + 2, [{ type: "unitStormed", id: 7, owner: 0 }]);
    expect(selectionText(root)).toContain(STORM_LINE);
    deliver(START + 3);
    expect(selectionText(root)).not.toContain(STORM_LINE);
  });

  it("warns when any one of several selected units is hit", () => {
    const { root, selection, deliver } = mounted();
    selection.set([7, 8]);
    deliver(START + 2, [{ type: "unitStormed", id: 7, owner: 0 }]);
    expect(selectionText(root)).toContain(STORM_LINE);
  });

  it("does not warn about a unit that is not selected", () => {
    const { root, selection, deliver } = mounted();
    selection.set([8]);
    deliver(START + 2, [{ type: "unitStormed", id: 7, owner: 0 }]);
    expect(selectionText(root)).not.toContain(STORM_LINE);
  });
});
