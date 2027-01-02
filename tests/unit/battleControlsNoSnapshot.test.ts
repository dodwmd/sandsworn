// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createBattleHost, type BattleHost } from "../../src/game/battleHost";
import { LAST_BUILT_KEY } from "../../src/ui/bindings";
import { press, sizedElement } from "../ui/support/pointerFixture";
import { putImageData, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness } from "./support/engineHarness";
import { transportFactory, type FakeWorkerTransport } from "./support/fakeWorkerTransport";

const harness = engineHarness();
let canvas: HTMLCanvasElement;
let host: BattleHost;
let transport: FakeWorkerTransport;

beforeEach(() => {
  stubCanvasContext();
  canvas = sizedElement(
    "canvas",
    harness.engine.getRenderWidth(),
    harness.engine.getRenderHeight(),
  );
  const workers = transportFactory();
  host = createBattleHost({
    engine: harness.engine,
    canvas,
    root: document.body,
    data: loadGameData(rawGameContent),
    createTransport: workers.create,
    onError: vi.fn(),
    onOutcome: vi.fn(),
  });
  host.start("level-01", "meridian");
  transport = workers.created[0];
});

afterEach(() => {
  host.end();
  putImageData.mockClear();
  document.body.replaceChildren();
});

function click(detail: number): void {
  const at = (type: string): MouseEvent =>
    new MouseEvent(type, { bubbles: true, clientX: 300, clientY: 200, detail });
  canvas.dispatchEvent(at("mousedown"));
  window.dispatchEvent(at("mouseup"));
}

describe("selection aids with no snapshot to read", () => {
  it("the host ignores a double click, Shift+digit and the last built key and raises no error", () => {
    expect(() => {
      click(1);
      click(2);
      press("Digit3", { shiftKey: true });
      press("Digit3", { shiftKey: true });
      press(LAST_BUILT_KEY);
      harness.frame();
    }).not.toThrow();
    expect(transport.posted.filter((message) => message.type === "commands")).toEqual([]);
  });
});
