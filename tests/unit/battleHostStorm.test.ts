// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createBattleHost } from "../../src/game/battleHost";
import { stubCanvasContext } from "./support/controlsHooks";
import { engineHarness } from "./support/engineHarness";
import { transportFactory } from "./support/fakeWorkerTransport";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const harness = engineHarness();
const WARNING_TICK = 3616;

function launch(): { root: HTMLElement; deliver: (tick: number) => void } {
  const root = document.createElement("div");
  const workers = transportFactory();
  const host = createBattleHost({
    engine: harness.engine,
    canvas: document.createElement("canvas"),
    root,
    data,
    createTransport: () => workers.create(),
    onError: vi.fn(),
    onOutcome: vi.fn(),
  });
  host.start("level-01", "meridian");
  const deliver = (tick: number): void => {
    workers.created[0].deliver(snapshotOfRows(tick, []));
  };
  return { root, deliver };
}

const stripText = (root: HTMLElement): string | null =>
  root.querySelector(".ui-toast-storm")?.textContent ?? null;

beforeEach(stubCanvasContext);

afterEach(() => {
  harness.engine.dispose();
});

describe("storm strip in a launched battle", () => {
  it("counts down to level-01's first storm from the schedule in its data", () => {
    const { root, deliver } = launch();
    deliver(WARNING_TICK);
    expect(stripText(root)).toBe("Glass storm in 0:30 from the W");
  });
});
