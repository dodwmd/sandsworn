// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import { SimClient } from "../../src/game/simClient";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { PlacementMode } from "../../src/ui/placement";
import { transportFactory } from "./support/fakeWorkerTransport";
import { selectionPorts } from "./support/selectionPorts";
import { requireFaction } from "./support/shippedData";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const BARRACKS_ID = 10;
const OTHER_ID = 11;
const rows = [
  {
    id: BARRACKS_ID,
    x: 4,
    y: 4,
    owner: 0,
    kind: EntityKind.structure,
    def: defs.structure("barracks")?.index ?? -1,
  },
  {
    id: OTHER_ID,
    x: 20,
    y: 4,
    owner: 0,
    kind: EntityKind.structure,
    def: defs.structure("barracks")?.index ?? -1,
  },
];

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
});

function mount(): {
  root: HTMLElement;
  submit: ReturnType<typeof vi.fn>;
  show: (id: number) => void;
} {
  const transport = transportFactory().create();
  const client = new SimClient(transport);
  const root = document.createElement("div");
  const submit = vi.fn();
  const ports = selectionPorts();
  stop = mountBattleHud(root, client, {
    defs,
    faction: requireFaction(data, "meridian"),
    queueLimit: 5,
    slabCost: 20,
    sellRefundPercent: 50,
    repairCostPercent: 25,
    repairHpPerSecond: 20,
    submit,
    placement: new PlacementMode(0),
    ...ports,
  });
  const rallies = [
    { producer: OTHER_ID, x: 1, y: 1 },
    { producer: BARRACKS_ID, x: 7, y: 9 },
  ];
  return {
    root,
    submit,
    show(id) {
      ports.selection.setStructure(id);
      transport.deliver({ ...snapshotOfRows(1, rows), hud: { ...EMPTY_HUD, rallies } });
    },
  };
}

describe("the Clear rally button in the battle hud", () => {
  it("sends one clearRally for the selected producer", () => {
    const { root, submit, show } = mount();
    show(BARRACKS_ID);
    const clear = root.querySelector<HTMLButtonElement>(".ui-structure-rally-clear");
    expect(clear?.hidden).toBe(false);
    clear?.click();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "clearRally", producerId: BARRACKS_ID },
    ]);
  });

  it("shows the selected producer's own rally when it is not the first entry", () => {
    const { root, show } = mount();
    show(BARRACKS_ID);
    expect(root.querySelector(".ui-structure")?.textContent).toContain("Rally: 7,9");
  });
});
