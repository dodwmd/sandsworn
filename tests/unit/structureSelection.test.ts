import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createShapeResolver } from "../../src/game/shapeResolver";
import {
  livingSelection,
  selectedFootprint,
  selectedStructureId,
  structurePanelView,
} from "../../src/game/structureSelection";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const shapeOf = createShapeResolver(data);
const BARRACKS = defIndexOf(data, "barracks");
const INFANTRY = defIndexOf(data, "infantry");
const TANK = defIndexOf(data, "medium-tank");
const barracks = data.structures.get("barracks");
if (!barracks) throw new Error("shipped data lacks the barracks");

const OWN_BARRACKS = 30;
const ENEMY_BARRACKS = 31;
const OWN_TANK = 11;
const PERCENT = 50;

const rows: Row[] = [
  { id: OWN_BARRACKS, x: 20, y: 30, owner: 0, def: BARRACKS, kind: EntityKind.structure },
  { id: ENEMY_BARRACKS, x: 60, y: 30, owner: 1, def: BARRACKS, kind: EntityKind.structure },
  { id: OWN_TANK, x: 5, y: 5, owner: 0, def: TANK, kind: EntityKind.unit },
];

function snapshot(queue: SnapshotMessage["hud"]["queue"] = []): SnapshotMessage {
  return { ...snapshotOfRows(1, rows), hud: { ...EMPTY_HUD, queue } };
}

describe("what stays selected", () => {
  it("keeps a lone own structure", () => {
    expect(livingSelection(snapshot(), [OWN_BARRACKS])).toEqual([OWN_BARRACKS]);
  });

  it("drops an enemy structure and unknown ids", () => {
    expect(livingSelection(snapshot(), [ENEMY_BARRACKS, 999])).toEqual([]);
  });

  it("keeps own units and never mixes in a structure", () => {
    expect(livingSelection(snapshot(), [OWN_BARRACKS, OWN_TANK])).toEqual([OWN_TANK]);
  });

  it("keeps only one structure", () => {
    expect(livingSelection(snapshot(), [OWN_BARRACKS, ENEMY_BARRACKS])).toEqual([OWN_BARRACKS]);
  });
});

describe("the selected structure", () => {
  it("is the lone own structure and nothing when units are selected", () => {
    expect(selectedStructureId(snapshot(), [OWN_BARRACKS])).toBe(OWN_BARRACKS);
    expect(selectedStructureId(snapshot(), [OWN_TANK])).toBeUndefined();
    expect(selectedStructureId(snapshot(), [])).toBeUndefined();
  });

  it("reports its footprint from its position and shape", () => {
    expect(selectedFootprint(snapshot(), [OWN_BARRACKS], shapeOf)).toEqual({
      x: 20,
      y: 30,
      ...barracks.footprint,
    });
    expect(selectedFootprint(snapshot(), [OWN_TANK], shapeOf)).toBeUndefined();
  });
});

describe("the structure panel view", () => {
  it("names the structure with health and the refund", () => {
    const view = structurePanelView(snapshot(), [OWN_BARRACKS], defs, PERCENT);
    expect(view).toMatchObject({
      name: barracks.name,
      hp: 1,
      maxHp: barracks.hp,
      queue: [],
      refund: Math.floor((barracks.cost * PERCENT) / 100),
    });
  });

  it("lists only this producer's queue, with progress and ready", () => {
    const queue = [
      { id: 1, producer: OWN_BARRACKS, kind: "unit", def: INFANTRY, progress: 0.4, ready: false },
      { id: 2, producer: OWN_BARRACKS, kind: "unit", def: INFANTRY, progress: 1, ready: true },
      { id: 3, producer: 77, kind: "unit", def: INFANTRY, progress: 0.1, ready: false },
    ] as const;
    const view = structurePanelView(snapshot([...queue]), [OWN_BARRACKS], defs, PERCENT);
    expect(view?.queue).toEqual([
      `${data.units.get("infantry")?.name ?? ""} 40%`,
      expect.stringMatching(/ ready$/),
    ]);
  });

  it("blocks the sale of the seat's only structure and allows it with another", () => {
    const only = { ...snapshotOfRows(1, [rows[0], rows[2]]), hud: EMPTY_HUD };
    expect(structurePanelView(only, [OWN_BARRACKS], defs, PERCENT)?.sellBlocked).toBe(
      "Keep at least one structure",
    );
    const two = snapshotOfRows(1, [rows[0], { ...rows[0], id: 35, x: 40 }, rows[1]]);
    expect(structurePanelView(two, [OWN_BARRACKS], defs, PERCENT)?.sellBlocked).toBeUndefined();
  });

  it("has no view for units, enemies or nothing", () => {
    expect(structurePanelView(snapshot(), [OWN_TANK], defs, PERCENT)).toBeUndefined();
    expect(structurePanelView(snapshot(), [ENEMY_BARRACKS], defs, PERCENT)).toBeUndefined();
    expect(structurePanelView(snapshot(), [], defs, PERCENT)).toBeUndefined();
  });
});
