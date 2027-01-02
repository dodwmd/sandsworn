import { vi } from "vitest";
import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { mountBattleHud } from "../../../src/game/battleHud";
import type { HudRecord, SnapshotMessage } from "../../../src/game/protocol";
import { SimClient } from "../../../src/game/simClient";
import { createDefLookup, EntityKind } from "../../../src/sim/defs";
import { PlacementMode } from "../../../src/ui/placement";
import { transportFactory } from "./fakeWorkerTransport";
import { selectionPorts } from "./selectionPorts";
import { requireFaction } from "./shippedData";
import { EMPTY_HUD, snapshotOfRows } from "./snapshotFixtures";

const data = loadGameData(rawGameContent);
export const defs = createDefLookup(data);
const faction = requireFaction(data, "meridian");
const yard = {
  id: 10,
  x: 4,
  y: 4,
  owner: 0,
  kind: EntityKind.structure,
  def: defs.structure("yard")?.index ?? -1,
};

export function setup(): {
  root: HTMLElement;
  submit: ReturnType<typeof vi.fn>;
  placement: PlacementMode;
  stop: () => void;
  deliver: (hud?: Partial<HudRecord>, overrides?: Partial<SnapshotMessage>) => void;
} {
  const transport = transportFactory().create();
  const client = new SimClient(transport);
  const root = document.createElement("div");
  const submit = vi.fn();
  const placement = new PlacementMode(0);
  const stop = mountBattleHud(root, client, {
    defs,
    faction,
    queueLimit: 5,
    slabCost: 20,
    sellRefundPercent: 50,
    repairCostPercent: 25,
    repairHpPerSecond: 20,
    submit,
    placement,
    ...selectionPorts(),
  });
  const deliver = (
    hud: Partial<HudRecord> = {},
    overrides: Partial<SnapshotMessage> = {},
  ): void => {
    const record: HudRecord = { ...EMPTY_HUD, supplies: 1000, ...hud };
    transport.deliver({ ...snapshotOfRows(1, [yard]), hud: record, ...overrides });
  };
  return { root, submit, placement, stop, deliver };
}
