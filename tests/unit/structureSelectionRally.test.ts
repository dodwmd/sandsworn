import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { SnapshotMessage } from "../../src/game/protocol";
import { defOfEntity, selectedRally, structurePanelView } from "../../src/game/structureSelection";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { requireFaction } from "./support/shippedData";
import { defIndexOf } from "./support/defIndex";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const context = {
  defs: createDefLookup(data),
  faction: requireFaction(data, "meridian"),
  queueLimit: 5,
};
const BARRACKS = defIndexOf(data, "barracks");
const POWER = defIndexOf(data, "power");
const OWN_BARRACKS = 30;
const OWN_POWER = 33;
const ENEMY_BARRACKS = 31;

const rows: Row[] = [
  { id: OWN_BARRACKS, x: 20, y: 30, owner: 0, def: BARRACKS, kind: EntityKind.structure },
  { id: ENEMY_BARRACKS, x: 60, y: 30, owner: 1, def: BARRACKS, kind: EntityKind.structure },
  { id: OWN_POWER, x: 50, y: 10, owner: 0, def: POWER, kind: EntityKind.structure },
];

function snapshot(rallies: SnapshotMessage["hud"]["rallies"]): SnapshotMessage {
  return { ...snapshotOfRows(1, rows), hud: { ...EMPTY_HUD, rallies } };
}

function selected(id: number): SelectionStore {
  const store = new SelectionStore();
  store.setStructure(id);
  return store;
}

const BARRACKS_RALLY = { producer: OWN_BARRACKS, x: 12, y: 9 };

describe("the selected producer's rally", () => {
  it("is the hud entry of the selected structure", () => {
    expect(selectedRally(snapshot([BARRACKS_RALLY]), selected(OWN_BARRACKS))).toEqual(
      BARRACKS_RALLY,
    );
  });

  it("is absent for another structure, a unit selection or no entry", () => {
    expect(selectedRally(snapshot([BARRACKS_RALLY]), selected(OWN_POWER))).toBeUndefined();
    expect(selectedRally(snapshot([]), selected(OWN_BARRACKS))).toBeUndefined();
    const units = new SelectionStore();
    units.set([OWN_BARRACKS]);
    expect(selectedRally(snapshot([BARRACKS_RALLY]), units)).toBeUndefined();
  });

  it("is absent for an enemy structure even if an entry names it", () => {
    const entry = { producer: ENEMY_BARRACKS, x: 1, y: 1 };
    expect(selectedRally(snapshot([entry]), selected(ENEMY_BARRACKS))).toBeUndefined();
  });
});

describe("the panel view of a producer", () => {
  it("offers the rally and shows its cell once set", () => {
    const view = structurePanelView(
      snapshot([BARRACKS_RALLY]),
      selected(OWN_BARRACKS),
      context,
      50,
    );
    expect(view).toMatchObject({ canRally: true, rally: { x: 12, y: 9 } });
  });

  it("offers the rally with no cell while none is set", () => {
    const view = structurePanelView(snapshot([]), selected(OWN_BARRACKS), context, 50);
    expect(view?.canRally).toBe(true);
    expect(view?.rally).toBeUndefined();
  });

  it("does not offer a rally on a structure that trains nothing", () => {
    const view = structurePanelView(snapshot([]), selected(OWN_POWER), context, 50);
    expect(view?.canRally).toBeFalsy();
  });
});

describe("the def of an entity", () => {
  it("is its def index when the snapshot holds it", () => {
    expect(defOfEntity(snapshot([]), OWN_POWER)).toBe(POWER);
  });

  it("is absent when the snapshot does not hold it", () => {
    expect(defOfEntity(snapshot([]), 999)).toBeUndefined();
  });
});
