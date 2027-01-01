// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { bindIdleHarvesterKey } from "../../src/game/idleHarvesterKey";
import { idleHarvesterIds, nextIdleHarvester } from "../../src/game/idleHarvesters";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { EntityKind } from "../../src/sim/defs";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { SelectionStore } from "../../src/ui/selectionStore";
import { IDLE_HARVESTER_KEY } from "../../src/ui/bindings";
import { press } from "../ui/support/pointerFixture";
import { defIndexOf } from "./support/defIndex";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const unitDefOf = createUnitDefLookup(data);
const HARVESTER = defIndexOf(data, "harvester");
const TANK = defIndexOf(data, "medium-tank");
const ENEMY = 1;

interface Spec {
  id: number;
  def?: number;
  owner?: number;
  order?: number;
  state?: number;
  kind?: number;
}

function snapshot(rows: readonly Spec[]): SnapshotMessage {
  const base = snapshotOfRows(
    1,
    rows.map(({ id, def, owner, kind }) => ({
      id,
      x: id * 2,
      y: id * 3,
      def: def ?? HARVESTER,
      owner,
      kind: kind ?? EntityKind.unit,
    })),
  );
  return {
    ...base,
    entities: {
      ...base.entities,
      order: Uint8Array.from(rows, (r) => r.order ?? Order.Idle),
      state: Uint8Array.from(rows, (r) => r.state ?? HarvestState.Idle),
    },
  };
}

describe("which harvesters are idle", () => {
  it("lists own harvesters with no order or a hold and an idle harvest state, by id", () => {
    const rows: Spec[] = [
      { id: 2 },
      { id: 3, order: Order.Move, state: HarvestState.ToGlint },
      { id: 4, state: HarvestState.Mining },
      { id: 5, state: HarvestState.Waiting },
      { id: 6, order: Order.Hold },
      { id: 11, order: Order.Hold, state: HarvestState.Mining },
      { id: 12, order: Order.Move },
      { id: 7, def: TANK },
      { id: 8, owner: ENEMY },
      { id: 9, kind: EntityKind.structure },
      { id: 10 },
    ];
    expect(idleHarvesterIds(snapshot(rows), unitDefOf)).toEqual([2, 6, 10]);
  });

  it("is empty when nothing is idle", () => {
    expect(idleHarvesterIds(snapshot([{ id: 3, state: HarvestState.Mining }]), unitDefOf)).toEqual(
      [],
    );
  });
});

describe("idle harvesters out of row order and in flight", () => {
  const LIFTER = defIndexOf(data, "lifter");

  it("lists ids ascending even when the rows are not", () => {
    expect(idleHarvesterIds(snapshot([{ id: 10 }, { id: 2 }, { id: 6 }]), unitDefOf)).toEqual([
      2, 6, 10,
    ]);
  });

  it("skips a harvester a lifter carries, but not one beside it", () => {
    const base = snapshot([{ id: 2 }, { id: 4, def: LIFTER }, { id: 5 }]);
    const entities = { ...base.entities, carriedBy: Int32Array.from([-1, -1, 4]) };
    expect(idleHarvesterIds({ ...base, entities }, unitDefOf)).toEqual([2]);
  });

  it("skips a harvester carried by the lifter with id zero", () => {
    const base = snapshot([{ id: 0, def: LIFTER }, { id: 1 }]);
    const entities = { ...base.entities, carriedBy: Int32Array.from([-1, 0]) };
    expect(idleHarvesterIds({ ...base, entities }, unitDefOf)).toEqual([]);
  });

  it("lists a harvester set down while its courier still names it as cargo", () => {
    const base = snapshot([{ id: 2 }, { id: 4, def: LIFTER }]);
    const entities = { ...base.entities, cargo: Int32Array.from([0, 2]) };
    expect(idleHarvesterIds({ ...base, entities }, unitDefOf)).toEqual([2]);
  });
});

describe("cycling through idle harvesters", () => {
  it("takes the first, then each next id, then wraps around", () => {
    const ids = [2, 5, 9];
    expect(nextIdleHarvester(ids, undefined)).toBe(2);
    expect(nextIdleHarvester(ids, 2)).toBe(5);
    expect(nextIdleHarvester(ids, 5)).toBe(9);
    expect(nextIdleHarvester(ids, 9)).toBe(2);
  });

  it("moves on from a harvester that is no longer idle by id order", () => {
    expect(nextIdleHarvester([2, 9], 5)).toBe(9);
    expect(nextIdleHarvester([2, 9], 12)).toBe(2);
  });

  it("finds nothing when no harvester is idle", () => {
    expect(nextIdleHarvester([], 4)).toBeUndefined();
  });
});

describe("the idle harvester key", () => {
  let latest: SnapshotMessage | undefined;
  let selection: SelectionStore;
  const centre = vi.fn();
  let stop: () => void;
  let overlay = false;

  beforeEach(() => {
    vi.resetAllMocks();
    selection = new SelectionStore();
    latest = snapshot([{ id: 2 }, { id: 3, state: HarvestState.Mining }, { id: 5 }]);
    overlay = false;
    stop = bindIdleHarvesterKey({
      latest: () => latest,
      unitDefOf,
      selection,
      centre,
      overlayOpen: () => overlay,
    });
  });

  afterEach(() => {
    stop();
  });

  it("selects the first idle harvester and centres on where it stands", () => {
    press(IDLE_HARVESTER_KEY);
    expect(selection.units).toEqual([2]);
    expect(centre).toHaveBeenCalledWith({ x: 4, y: 6 });
  });

  it("selects the next idle harvester on repeat and wraps", () => {
    press(IDLE_HARVESTER_KEY);
    press(IDLE_HARVESTER_KEY);
    expect(selection.units).toEqual([5]);
    expect(centre).toHaveBeenLastCalledWith({ x: 10, y: 15 });
    press(IDLE_HARVESTER_KEY);
    expect(selection.units).toEqual([2]);
  });

  it("changes nothing when no harvester is idle or no snapshot has arrived", () => {
    selection.set([5]);
    latest = snapshot([{ id: 3, state: HarvestState.Mining }]);
    press(IDLE_HARVESTER_KEY);
    latest = undefined;
    press(IDLE_HARVESTER_KEY);
    expect(selection.units).toEqual([5]);
    expect(centre).not.toHaveBeenCalled();
  });

  it("does nothing while the help overlay is open", () => {
    overlay = true;
    press(IDLE_HARVESTER_KEY);
    expect(selection.units).toEqual([]);
    expect(centre).not.toHaveBeenCalled();
    overlay = false;
    press(IDLE_HARVESTER_KEY);
    expect(selection.units).toEqual([2]);
  });

  it("stops listening when disposed", () => {
    stop();
    press(IDLE_HARVESTER_KEY);
    expect(selection.units).toEqual([]);
  });
});
