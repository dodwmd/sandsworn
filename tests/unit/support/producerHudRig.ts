import { vi } from "vitest";
import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { mountBattleHud } from "../../../src/game/battleHud";
import type { HudQueueEntry, HudRecord, SnapshotMessage } from "../../../src/game/protocol";
import { SimClient } from "../../../src/game/simClient";
import { PlacementMode } from "../../../src/ui/placement";
import { SelectionStore } from "../../../src/ui/selectionStore";
import { createDefLookup, EntityKind } from "../../../src/sim/defs";
import { requireFaction } from "./shippedData";
import { transportFactory } from "./fakeWorkerTransport";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./snapshotFixtures";

export const data = loadGameData(rawGameContent);
export const defs = createDefLookup(data);
const faction = requireFaction(data, "meridian");
export const BARRACKS_ID = 10;
export const FACTORY_ID = 11;
export const ENEMY_BARRACKS_ID = 12;
export const REFINERY_ID = 13;

export function structure(id: number, defId: string, owner = 0): Row {
  const index = defs.structure(defId)?.index ?? -1;
  return { id, x: 4, y: 4, owner, kind: EntityKind.structure, def: index };
}

export const rows = [
  structure(BARRACKS_ID, "barracks"),
  structure(FACTORY_ID, "factory"),
  structure(ENEMY_BARRACKS_ID, "barracks", 1),
  structure(REFINERY_ID, "refinery"),
];

export function unitEntry(unitId: string, id: number, progress = 0.5): HudQueueEntry {
  const def = defs.unit(unitId)?.index ?? -1;
  return { id, producer: BARRACKS_ID, kind: "unit", def, progress, ready: false };
}

export function setup(): {
  root: HTMLElement;
  submit: ReturnType<typeof vi.fn>;
  selection: SelectionStore;
  stop: () => void;
  deliver: (overrides?: Partial<SnapshotMessage>) => void;
} {
  const transport = transportFactory().create();
  const client = new SimClient(transport);
  const root = document.createElement("div");
  document.body.append(root);
  const submit = vi.fn();
  const selection = new SelectionStore();
  const stop = mountBattleHud(root, client, {
    defs,
    faction,
    queueLimit: 5,
    slabCost: 20,
    sellRefundPercent: 50,
    repairCostPercent: 25,
    repairHpPerSecond: 20,
    submit,
    placement: new PlacementMode(0),
    selection,
    unitDefOf: () => undefined,
  });
  const deliver = (overrides: Partial<SnapshotMessage> = {}): void => {
    const hud: HudRecord = { ...EMPTY_HUD, supplies: 1000 };
    transport.deliver({ ...snapshotOfRows(1, rows), hud, ...overrides });
  };
  return { root, submit, selection, stop, deliver };
}
