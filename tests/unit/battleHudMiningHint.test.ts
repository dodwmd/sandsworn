// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import { MINING_HINT } from "../../src/game/miningNotice";
import type { SnapshotMessage } from "../../src/game/protocol";
import { SimClient } from "../../src/game/simClient";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { createDefLookup } from "../../src/sim/defs";
import { HarvestState } from "../../src/sim/harvestState";
import { PlacementMode } from "../../src/ui/placement";
import { transportFactory } from "./support/fakeWorkerTransport";
import { selectionPorts } from "./support/selectionPorts";
import { requireFaction } from "./support/shippedData";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const harvester = defs.unit("harvester")?.index ?? -1;
const context = {
  defs,
  faction: requireFaction(data, "meridian"),
  queueLimit: 5,
  slabCost: 20,
  submit: vi.fn(),
  placement: new PlacementMode(0),
  selection: selectionPorts().selection,
  sellRefundPercent: 50,
  unitDefOf: createUnitDefLookup(data),
};

const own = (state: number): Row => ({ id: 7, x: 1, y: 1, owner: 0, def: harvester, state });

function mounted(): { root: HTMLElement; deliver: (rows: Row[], events?: unknown[]) => void } {
  const transport = transportFactory().create();
  const root = document.createElement("div");
  stop = mountBattleHud(root, new SimClient(transport), context);
  let tick = 0;
  const deliver = (rows: Row[], events: unknown[] = []): void => {
    tick += 1;
    transport.deliver({ ...snapshotOfRows(tick, rows), events } as SnapshotMessage);
  };
  return { root, deliver };
}

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
});

const hintOf = (root: HTMLElement): HTMLElement | null => root.querySelector(".ui-hud-hint");

describe("the battle HUD mining hint", () => {
  it("guides an idle start, beside any refusal, and goes once a harvester works", () => {
    const { root, deliver } = mounted();
    deliver([own(HarvestState.Idle)]);
    expect(hintOf(root)?.textContent).toBe(MINING_HINT);
    expect(hintOf(root)?.hidden).toBe(false);
    deliver(
      [own(HarvestState.Idle)],
      [{ type: "commandRejected", reason: "noRefinery", player: 0 }],
    );
    expect(root.querySelector(".ui-hud-notice")?.textContent).toBe("You have no refinery");
    expect(hintOf(root)?.textContent).toBe(MINING_HINT);
    deliver([own(HarvestState.ToGlint)]);
    expect(hintOf(root)?.hidden).toBe(true);
  });
});
