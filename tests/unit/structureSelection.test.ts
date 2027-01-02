import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createShapeResolver } from "../../src/game/shapeResolver";
import {
  ownStructureCount,
  selectedFootprint,
  selectedStructureId,
  structurePanelView,
} from "../../src/game/structureSelection";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { defIndexOf } from "./support/defIndex";
import { requireFaction } from "./support/shippedData";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const shapeOf = createShapeResolver(data);
const BARRACKS = defIndexOf(data, "barracks");
const REFINERY = defIndexOf(data, "refinery");
const POWER = defIndexOf(data, "power");
const INFANTRY = defIndexOf(data, "infantry");
const TANK = defIndexOf(data, "medium-tank");
const barracks = data.structures.get("barracks");
const refinery = data.structures.get("refinery");
const power = data.structures.get("power");
if (!barracks || !refinery || !power) throw new Error("shipped data lacks a structure");

const context = { defs, faction: requireFaction(data, "meridian"), queueLimit: 5 };
const OWN_BARRACKS = 30;
const ENEMY_BARRACKS = 31;
const OWN_REFINERY = 32;
const OWN_POWER = 33;
const OWN_TANK = 11;
const PERCENT = 50;

const rows: Row[] = [
  { id: OWN_BARRACKS, x: 20, y: 30, owner: 0, def: BARRACKS, kind: EntityKind.structure },
  { id: ENEMY_BARRACKS, x: 60, y: 30, owner: 1, def: BARRACKS, kind: EntityKind.structure },
  { id: OWN_REFINERY, x: 40, y: 30, owner: 0, def: REFINERY, kind: EntityKind.structure },
  { id: OWN_POWER, x: 50, y: 10, owner: 0, def: POWER, kind: EntityKind.structure },
  { id: OWN_TANK, x: 5, y: 5, owner: 0, def: TANK, kind: EntityKind.unit },
];

function snapshot(
  queue: SnapshotMessage["hud"]["queue"] = [],
  use: readonly Row[] = rows,
): SnapshotMessage {
  return { ...snapshotOfRows(1, use), hud: { ...EMPTY_HUD, queue } };
}

function structureStore(id: number): SelectionStore {
  const store = new SelectionStore();
  store.setStructure(id);
  return store;
}

function unitStore(ids: number[]): SelectionStore {
  const store = new SelectionStore();
  store.set(ids);
  return store;
}

describe("the selected structure", () => {
  it("is the clicked own structure", () => {
    expect(selectedStructureId(snapshot(), structureStore(OWN_BARRACKS))).toBe(OWN_BARRACKS);
  });

  it("is never guessed from a unit selection, even when the id is an own structure", () => {
    expect(selectedStructureId(snapshot(), unitStore([OWN_BARRACKS]))).toBeUndefined();
    expect(selectedStructureId(snapshot(), unitStore([OWN_TANK]))).toBeUndefined();
    expect(selectedStructureId(snapshot(), unitStore([]))).toBeUndefined();
  });

  it("is nothing when the id is not an own structure in the snapshot", () => {
    expect(selectedStructureId(snapshot(), structureStore(ENEMY_BARRACKS))).toBeUndefined();
    expect(selectedStructureId(snapshot(), structureStore(OWN_TANK))).toBeUndefined();
    expect(selectedStructureId(snapshot(), structureStore(999))).toBeUndefined();
  });

  it("reports the footprint at its position, wider than tall for a refinery", () => {
    expect(refinery.footprint.w).not.toBe(refinery.footprint.h);
    expect(selectedFootprint(snapshot(), structureStore(OWN_REFINERY), shapeOf)).toEqual({
      x: 40,
      y: 30,
      w: refinery.footprint.w,
      h: refinery.footprint.h,
    });
    expect(selectedFootprint(snapshot(), unitStore([OWN_TANK]), shapeOf)).toBeUndefined();
  });
});

describe("counting own structures", () => {
  it("counts only own structures", () => {
    expect(ownStructureCount(snapshot())).toBe(3);
    expect(ownStructureCount(snapshotOfRows(1, [rows[1], rows[4]]))).toBe(0);
  });
});

describe("the structure panel view", () => {
  it("names the structure with health and the refund", () => {
    const view = structurePanelView(snapshot(), structureStore(OWN_BARRACKS), context, PERCENT);
    expect(view).toMatchObject({
      name: barracks.name,
      hp: 1,
      maxHp: barracks.hp,
      queue: [],
      refund: Math.floor((barracks.cost * PERCENT) / 100),
    });
  });

  it("carries the queue limit of the rules", () => {
    const limited = { ...context, queueLimit: 7 };
    const view = structurePanelView(snapshot(), structureStore(OWN_BARRACKS), limited, PERCENT);
    expect(view?.queueLimit).toBe(7);
  });

  it("rounds the refund down", () => {
    const view = structurePanelView(snapshot(), structureStore(OWN_POWER), context, 1);
    expect(power.cost % 100).not.toBe(0);
    expect(view?.refund).toBe(Math.floor(power.cost / 100));
  });

  it("lists only this producer's queue, with progress and ready", () => {
    const queue = [
      { id: 1, producer: OWN_BARRACKS, kind: "unit", def: INFANTRY, progress: 0.4, ready: false },
      { id: 2, producer: OWN_BARRACKS, kind: "unit", def: INFANTRY, progress: 1, ready: true },
      { id: 3, producer: 77, kind: "unit", def: INFANTRY, progress: 0.1, ready: false },
    ] as const;
    const view = structurePanelView(
      snapshot([...queue]),
      structureStore(OWN_BARRACKS),
      context,
      PERCENT,
    );
    const name = data.units.get("infantry")?.name ?? "";
    expect(view?.queue).toEqual([
      { id: 1, label: `${name} 40%`, cancelLabel: `Cancel ${name}` },
      { id: 2, label: `${name} ready`, cancelLabel: `Cancel ${name}` },
    ]);
  });

  it("lists what a producer trains, with this producer's queued copies", () => {
    const queue = [
      { id: 1, producer: OWN_BARRACKS, kind: "unit", def: INFANTRY, progress: 0.4, ready: false },
      { id: 3, producer: 77, kind: "unit", def: INFANTRY, progress: 0.1, ready: false },
    ] as const;
    const hud = { ...EMPTY_HUD, supplies: 1000, queue: [...queue] };
    const view = structurePanelView(
      { ...snapshot(), hud },
      structureStore(OWN_BARRACKS),
      context,
      PERCENT,
    );
    expect(view?.units).toMatchObject([{ id: "infantry", queued: 1, progress: 0.4 }]);
  });

  it("lists no units for a structure that trains nothing", () => {
    expect(
      structurePanelView(snapshot(), structureStore(OWN_REFINERY), context, PERCENT)?.units,
    ).toEqual([]);
  });

  it("blocks the sale of the seat's only structure and allows it with another", () => {
    const only = snapshot([], [rows[0], rows[4]]);
    expect(
      structurePanelView(only, structureStore(OWN_BARRACKS), context, PERCENT)?.sellBlocked,
    ).toBe("Keep at least one structure");
    expect(
      structurePanelView(snapshot(), structureStore(OWN_BARRACKS), context, PERCENT)?.sellBlocked,
    ).toBeUndefined();
  });

  it("has no view for units, enemies or nothing", () => {
    expect(structurePanelView(snapshot(), unitStore([OWN_TANK]), context, PERCENT)).toBeUndefined();
    expect(
      structurePanelView(snapshot(), structureStore(ENEMY_BARRACKS), context, PERCENT),
    ).toBeUndefined();
    expect(structurePanelView(snapshot(), unitStore([]), context, PERCENT)).toBeUndefined();
  });
});
