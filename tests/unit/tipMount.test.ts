// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createGlintLedger } from "../../src/game/glintLedger";
import { HUD_COVER_SELECTORS } from "../../src/game/hudCover";
import { mountHudRects } from "../../src/game/hudRects";
import { mountTip, type TipMountDeps } from "../../src/game/tipMount";
import { PlacementMode } from "../../src/ui/placement";
import { mouse, sizedElement } from "../ui/support/pointerFixture";
import { snapshotOfRows } from "./support/snapshotFixtures";

const AT: [number, number] = [100, 80];
const SIDE_LEFT = 600;

interface Rig {
  readonly root: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly placement: PlacementMode;
  readonly state: { overlay: boolean };
  readonly step: () => void;
  readonly tipShown: () => boolean;
}

function rig(): Rig {
  const root = document.createElement("div");
  document.body.append(root);
  const side = document.createElement("aside");
  side.className = "ui-side";
  side.getBoundingClientRect = () =>
    ({ left: SIDE_LEFT, right: 800, top: 0, bottom: 600, width: 200, height: 600 }) as DOMRect;
  root.append(side);
  const canvas = sizedElement("canvas", 800, 600);
  const level = {
    width: 4,
    height: 4,
    terrain: new Uint8Array(16),
    slab: new Uint8Array(16),
  };
  const placement = new PlacementMode(0);
  const state = { overlay: false };
  const deps: TipMountDeps = {
    root,
    canvas,
    level,
    glint: createGlintLedger(level, new Int32Array(16)),
    unitDefOf: () => undefined,
    structureDefOf: () => undefined,
    factionOf: () => undefined,
    placement,
    hud: mountHudRects(root, HUD_COVER_SELECTORS),
    latest: () => snapshotOfRows(1, []),
    targetAt: () => ({ kind: "cell", x: 1, y: 1 }),
    overlayOpen: () => state.overlay,
  };
  const tip = mountTip(deps);
  return {
    root,
    canvas,
    placement,
    state,
    step: () => {
      tip.step();
    },
    tipShown: () => root.querySelector<HTMLElement>('[role="tooltip"]')?.hidden === false,
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("mountTip", () => {
  it("shows the terrain under the pointer", () => {
    const { canvas, step, tipShown } = rig();
    mouse(canvas, "mousemove", AT);
    step();
    expect(tipShown()).toBe(true);
  });

  it("hides while the pointer is over a HUD element from the cover list", () => {
    const { canvas, step, tipShown } = rig();
    mouse(canvas, "mousemove", [SIDE_LEFT, 80]);
    step();
    expect(tipShown()).toBe(false);
  });

  it("hides while a structure or slab is being placed", () => {
    const { canvas, placement, step, tipShown } = rig();
    placement.enterSlab();
    mouse(canvas, "mousemove", AT);
    step();
    expect(tipShown()).toBe(false);
    placement.cancel();
    mouse(canvas, "mousemove", [101, 80]);
    step();
    expect(tipShown()).toBe(true);
  });

  it("hides while the help overlay is open", () => {
    const { canvas, state, step, tipShown } = rig();
    state.overlay = true;
    mouse(canvas, "mousemove", AT);
    step();
    expect(tipShown()).toBe(false);
  });
});
