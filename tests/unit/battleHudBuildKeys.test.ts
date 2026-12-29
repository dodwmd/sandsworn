// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { mountBattleHud } from "../../src/game/battleHud";
import type { HudQueueEntry, HudRecord, SnapshotMessage } from "../../src/game/protocol";
import { SimClient } from "../../src/game/simClient";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { PlacementMode } from "../../src/ui/placement";
import { press } from "../ui/support/pointerFixture";
import { selectionPorts } from "./support/selectionPorts";
import { transportFactory } from "./support/fakeWorkerTransport";
import { requireFaction } from "./support/shippedData";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const faction = requireFaction(data, "meridian");
const STRUCTURE_PRODUCER = 4294967295;
const yard = {
  id: 10,
  x: 4,
  y: 4,
  owner: 0,
  kind: EntityKind.structure,
  def: defs.structure("yard")?.index ?? -1,
};

function queueEntry(id: string, itemId: number, ready: boolean): HudQueueEntry {
  const def = defs.structure(id)?.index ?? -1;
  return {
    id: itemId,
    producer: STRUCTURE_PRODUCER,
    kind: "structure",
    def,
    progress: ready ? 1 : 0.4,
    ready,
  };
}

function setup(): {
  root: HTMLElement;
  placement: PlacementMode;
  stop: () => void;
  deliver: (hud?: Partial<HudRecord>, overrides?: Partial<SnapshotMessage>) => void;
} {
  const transport = transportFactory().create();
  const client = new SimClient(transport);
  const root = document.createElement("div");
  document.body.append(root);
  const placement = new PlacementMode(0);
  const stop = mountBattleHud(root, client, {
    defs,
    faction,
    queueLimit: 5,
    slabCost: 20,
    submit: vi.fn(),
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
  return { root, placement, stop, deliver };
}

let stopAll: (() => void) | undefined;
afterEach(() => {
  stopAll?.();
  stopAll = undefined;
  document.body.replaceChildren();
});

const notice = (root: HTMLElement): HTMLElement | null => root.querySelector(".ui-hud-notice");
const structureButtons = (root: HTMLElement): HTMLButtonElement[] => [
  ...root.querySelectorAll<HTMLButtonElement>(".ui-structures button"),
];

describe("ready cue in the battle hud", () => {
  it("announces a ready structure by name in the notice line", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    const queue = [queueEntry("power", 3, true)];
    deliver({ queue }, { events: [{ type: "structureReady", itemId: 3, player: 0 }] });
    expect(notice(root)?.textContent).toBe("Power Plant ready: click to place");
    expect(notice(root)?.hidden).toBe(false);
    expect(notice(root)?.dataset.tone).toBe("info");
  });

  it("marks a refusal as a warning and lets it win over the ready text", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    const queue = [queueEntry("power", 3, true)];
    const events = [
      { type: "structureReady", itemId: 3, player: 0 },
      { type: "commandRejected", reason: "queueFull", player: 0 },
    ];
    deliver({ queue }, { events });
    expect(notice(root)?.textContent).toBe("Queue is full");
    expect(notice(root)?.dataset.tone).toBe("warning");
  });

  it("pulses the ready item in the list", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver({ queue: [queueEntry("power", 3, true)] });
    const pulsing = structureButtons(root).filter((b) =>
      b.classList.contains("ui-production-ready"),
    );
    expect(pulsing.map((b) => b.textContent)).toEqual([expect.stringContaining("Power Plant")]);
  });
});

describe("build menu hotkeys", () => {
  it("B focuses the structure list", () => {
    const { root, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    press("KeyB");
    expect(structureButtons(root)).toContain(document.activeElement);
  });

  it("R starts placing the first ready structure", () => {
    const { placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ queue: [queueEntry("power", 3, false), queueEntry("barracks", 4, true)] });
    press("KeyR");
    expect(placement.state).toEqual({ kind: "placingStructure", structureId: "barracks" });
  });

  it("R does nothing while nothing is ready", () => {
    const { placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ queue: [queueEntry("power", 3, false)] });
    press("KeyR");
    expect(placement.state.kind).toBe("idle");
  });

  it("C starts placing concrete when the glint covers a slab", () => {
    const { placement, stop, deliver } = setup();
    stopAll = stop;
    deliver();
    press("KeyC");
    expect(placement.state).toEqual({ kind: "placingSlab" });
  });

  it("C does nothing when a slab cannot be paid for", () => {
    const { placement, stop, deliver } = setup();
    stopAll = stop;
    deliver({ supplies: 19 });
    press("KeyC");
    expect(placement.state.kind).toBe("idle");
  });

  it("stops listening once the hud is unmounted", () => {
    const { placement, stop, deliver } = setup();
    deliver();
    stop();
    press("KeyC");
    expect(placement.state.kind).toBe("idle");
  });
});
